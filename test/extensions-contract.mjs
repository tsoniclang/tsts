import assert from "node:assert/strict";
import { checkProject, defineExtensionFactKey } from "@tsoniclang/tsts";

const name = "/src/entry.ts";
const source = "function id<T>(value: T): T { return value; } const value = id(4);";
const check = (extensions, text = source, options = {}) => {
  const result = checkProject({
    currentDirectory: "/src", useCaseSensitiveFileNames: true, includeBundledLibraries: true,
    files: new Map([[name, text]]), rootFiles: [name], compilerOptions: { strict: true, lib: ["es5"], ...options },
    extensions,
  });
  assert.equal(result.kind, "program");
  return result.program;
};
const identity = id => ({ id, version: "1.0" });
const key = (extensionId, name) => defineExtensionFactKey({
  extensionId, name, snapshot: value => Object.freeze({ ...value }), equals: (first, second) => first.type === second.type,
});
const selected = key("app.selection", "selected");
const lazy = key("app.selection", "computed");
const mirror = key("app.mirror", "result");
assert.throws(() => key("app.selection", "selected"), /already defined/);
const order = [];
let file, node, queries, retained, register, observer;
let computes = 0;

const first = {
  identity: identity("app.selection"),
  initialize(context) {
    register = context.registerFactResolver;
    register(lazy, (subject, context) => {
      computes++;
      return { value: context.facts.get(subject, selected) };
    });
  },
  analyzeSource(context) {
    order.push("first");
    assert.ok(Object.isFrozen(context.source) && Object.isFrozen(context));
    file = context.source.getSourceFile(name);
    queries = context.source.getSourceFileQueries(file);
    const { ast, checker } = queries;
    const nodes = [file];
    for (const current of nodes) ast.forEachChild(current, child => nodes.push(child));
    node = nodes.find(ast.is.IsCallExpression);
    const selection = checker.getResolvedCallInfo(node, () => null);
    assert.ok(selection.kind === "complete" && selection.value.call === node);
    const value = { type: checker.typeToString(checker.getTypeAtLocation(node)) };
    const evidence = [{ message: "selected", details: { arity: 1 } }];
    retained = context.facts;
    assert.equal(retained.set(node, selected, value, evidence), "inserted");
    assert.equal(retained.set(node, selected, value), "idempotent");
    value.type = "changed";
    evidence[0].details.arity = 100;
  },
};
const second = {
  identity: identity("app.mirror"),
  dependencies: { dependsOn: ["app.selection"] },
  analyzeSource({ source, facts, factResolver }) {
    order.push("second");
    observer = facts;
    assert.ok(source.getSourceFileQueries(file) === queries);
    assert.ok(facts.has(node, selected));
    assert.equal(retained.set(node, selected, { type: "changed" }), "sealed");
    const derived = factResolver.resolve(node, lazy);
    assert.equal(derived.type, "4");
    assert.ok(factResolver.resolve(node, lazy) === derived);
    assert.equal(facts.set(node, mirror, derived), "inserted");
  },
};
const checked = check([second, first]);
assert.deepEqual(checked.extensionDiagnostics, []);
assert.deepEqual(order, ["first", "second"]);
assert.equal(computes, 1);
assert.ok(checked.getSourceFileQueries(file) === queries);
assert.ok(Object.isFrozen(checked.sourceFacts.getFacts(node)));
assert.deepEqual(checked.sourceFacts.getFacts(node).map(item => item.key.id), [selected.id, lazy.id, mirror.id]);
assert.equal(checked.sourceFacts.getFacts(undefined).length, 0);
assert.equal(checked.sourceFacts.getFact(node, mirror).type, "4");
assert.equal(checked.sourceFacts.getFactEntry(node, selected).evidence[0].details.arity, 1);
assert.equal(checked.sourceFacts.getFact(file, selected), undefined);
assert.throws(() => checked.sourceFacts.getFact(node, { ...selected }), /Unregistered/);
assert.throws(() => observer.get(node, mirror), /closed/);
assert.throws(() => register(lazy, () => undefined), /closed/);
const oldNode = node;
const again = check([first, second]);
assert.deepEqual(again.extensionDiagnostics, []);
assert.equal(again.sourceFacts.getFact(oldNode, selected), undefined);
assert.equal(checked.sourceFacts.getFact(node, selected), undefined);
assert.equal(computes, 2);

function refused(extensions, expected) {
  const result = check(extensions);
  assert.throws(() => result.sourceFacts, /not published/);
  assert.deepEqual(result.extensionDiagnostics.map(item => item.numericCode), expected);
}
const bad = { identity: identity("app.bad") };
refused([first, first], [9000002]);
refused([second], [9000003]);
refused([second, { ...first, dependencies: { dependsOn: ["app.mirror"] } }], [9000004]);
refused([first, { ...bad, dependencies: { runsAfter: ["app.selection"] }, analyzeSource({ facts }) {
  facts.get(node, selected);
} }], [9000038]);
refused([first, { ...bad, dependencies: { dependsOn: ["app.selection"] }, analyzeSource({ facts }) {
  facts.set(node, selected, { type: "foreign" });
} }], [9000033]);
refused([{ ...first, analyzeSource({ facts }) { facts.set(oldNode, selected, { type: "stale" }); } }], [9000029]);
refused([{ ...first, analyzeSource({ facts, source }) {
  const file = source.getSourceFile(name);
  facts.set(file, selected, { type: "4" });
  facts.set(file, selected, { type: "string" });
} }], [9000001]);

const diagnostic = {
  extensionId: "policy", extensionCode: "NOTICE", numericCode: 11001, category: "warning", message: "read",
};
const policy = {
  identity: { ...identity("policy"), diagnosticRange: { start: 11000, end: 11009 } },
  analyzeSource({ source, diagnostics }) {
    diagnostics.append({ ...diagnostic, nodeOrSpan: source.getSourceFile(name) });
  },
};
const warning = check([policy]);
assert.equal(warning.extensionDiagnostics.length, 1);
assert.ok(warning.extensionDiagnostics[0].nodeOrSpan === warning.getSourceFile(name));
const unclaimed = {
  identity: { id: "external", version: "1" },
  dependencies: { runsAfter: ["policy"] },
  analyzeSource({ source, diagnostics }) {
    const sourceFile = source.getSourceFile(name);
    diagnostics.append({
      ...diagnostic, extensionId: "external", numericCode: 9901180, nodeOrSpan: { sourceFile, pos: 1, end: 2 },
    });
  },
};
const report = check([policy, unclaimed]);
assert.deepEqual(report.extensionDiagnostics.map(item => item.numericCode), [11001, 9901180]);
assert.equal(report.extensionDiagnostics[1].nodeOrSpan.pos, 1);
assert.ok(Object.isFrozen(report.extensionDiagnostics[1].nodeOrSpan));
refused([policy, { ...unclaimed, analyzeSource({ diagnostics }) {
  diagnostics.append({ ...diagnostic, extensionId: "external" });
} }], [11001, 9000028]);
for (const locate of [
  sourceFile => ({ node: sourceFile }),
  sourceFile => ({ nodeOrSpan: { sourceFile, pos: 2, end: 1 } }),
  sourceFile => ({ nodeOrSpan: { sourceFile, pos: 1, end: 100000 } }),
  () => ({ nodeOrSpan: { sourceFile: warning.getSourceFile(name), pos: 0, end: 0 } }),
]) refused([{ ...policy, analyzeSource({ source, diagnostics }) {
  diagnostics.append({ ...diagnostic, ...locate(source.getSourceFile(name)) });
} }], [9000032]);
diagnostic.numericCode = 11010;
refused([policy], [9000028]);
diagnostic.extensionId = "app.selection";
refused([policy], [9000031]);
const before = order.length;
assert.throws(() => check([first], "const x = missing;").sourceFacts, /not published/);
assert.throws(() => check([first], source, { noCheck: true }).sourceFacts, /not published/);
assert.equal(before, order.length);
console.log("source_extensions=pass (exact checked identity, authority, ordering, rollback, lazy facts, diagnostics)");
