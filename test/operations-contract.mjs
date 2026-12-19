import assert from "node:assert/strict";
import {
  checkProject, createSourceSemanticsExtension, pointerOperationFactKey, rawPointerOperationFactKey,
  pointerFactKey, rawPointerFactKey, functionPointerFactKey, fieldFactKey, structFactKey,
  sourceMarkerFactKey, attributeFactKey, defaultValueFactKey, flowStateFactKey, argumentPassingFactKey,
} from "@tsoniclang/tsts";

const names = {
  Ptr: "pointer", Raw: "raw-pointer", Callback: "function-pointer",
};
const operations = {
  addr: "address-of", alloc: "allocate", load: "load", store: "store", eq: "equal-pointer",
  hash: "hash-pointer", bind: "bind-pointer", project: "project-pointer",
  raw: "bind-raw-pointer", rawEq: "equal-raw-pointer", rawHash: "hash-raw-pointer",
  move: "move", borrow: "shared-borrow", borrowMut: "mutable-borrow",
  input: "read-only-reference", output: "write-only-reference", inout: "read-write-reference",
  field: "field", struct: "struct", attr: "attribute", zero: "default-value",
};
const declarations = `
  export type Ptr<T> = { readonly x: T };
  export type Raw = { readonly id: string };
  export type Callback<P extends unknown[], R> = (...args: P) => R;
  export declare function addr<T>(value: T): Ptr<T>;
  export declare function alloc<T>(value: T): Ptr<T>;
  export declare function load<T>(pointer: Ptr<T>): T;
  export declare function store<T>(pointer: Ptr<T>, value: T): void;
  export declare function eq<T>(a: Ptr<T>, b: Ptr<T>): boolean;
  export declare function hash<T>(p: Ptr<T>): number;
  export declare function bind<T>(id: object, get: () => T, put: (v: T) => void): Ptr<T>;
  export declare function project<T, U>(src: Ptr<T>, get: (v: T) => U, put: (v: U) => T): Ptr<U>;
  export declare function raw(id: object): Raw;
  export declare function rawEq(a: Raw, b: Raw): boolean;
  export declare function rawHash(a: Raw): number;
  export declare function move<T>(v: T): T;
  export declare function borrow<T>(v: T): T;
  export declare function borrowMut<T>(v: T): T;
  export declare function input<T>(v: T): T;
  export declare function output<T>(v: T): T;
  export declare function inout<T>(v: T): T;
  export declare function field<T>(): T;
  export declare function struct<T>(fields: T): T;
  export declare function attr<T>(name: string): T;
  export declare function zero<T>(): T;
`;
const extension = createSourceSemanticsExtension({ modules: [{
  moduleSpecifier: "./memory",
  exports: [
    ...Object.entries(names).map(([exportName, marker]) => ({ kind: "type-marker", exportName, marker })),
    ...Object.entries(operations).map(([exportName, marker]) => ({ kind: "call-marker", exportName, marker })),
  ],
}] });
const entry = "/src/main.ts";
function compile(body) {
  const text = 'import * as m from "./memory";\n' + body;
  const result = checkProject({
    currentDirectory: "/src", useCaseSensitiveFileNames: true, includeBundledLibraries: true, rootFiles: [entry],
    compilerOptions: { strict: true, module: "esnext", moduleResolution: "bundler", lib: ["es5"] },
    files: new Map([[entry, text], ["/src/memory.d.ts", declarations]]), extensions: [extension],
  });
  assert.equal(result.kind, "program");
  assert.deepEqual(result.program.diagnostics.map(issue => issue.message), []);
  return result.program;
}
const shorthand = compile("const count = 7; const pair = { count }; const selected = pair.count;");
const sourceFile = shorthand.getSourceFile(entry);
const syntax = [sourceFile];
for (const current of syntax) shorthand.ast.forEachChild(current, child => syntax.push(child));
const property = syntax.find(shorthand.ast.is.IsShorthandPropertyAssignment);
const access = syntax.find(shorthand.ast.is.IsPropertyAccessExpression);
const local = syntax.find(shorthand.ast.is.IsVariableDeclaration);
assert.ok(property && access && local);
const storageChecker = shorthand.getSourceFileQueries(sourceFile).checker;
assert.equal("getResolvedSymbol" in storageChecker, false);
const reference = shorthand.ast.name(property);
assert.equal(storageChecker.getResolvedStorageInfo(access)?.declaration === property, true);
assert.equal(storageChecker.getResolvedStorageInfo(reference)?.declaration === local, true);
assert.equal(storageChecker.getResolvedStorageInfo(reference)?.writable, false);
assert.equal(storageChecker.getSymbolDeclarations(storageChecker.getSymbolAtLocation(reference)).includes(property), true);

const references = compile("const escape = m.load; const fake = { load: () => 1 }; fake.load();");
const declared = [references.getSourceFile("/src/memory.d.ts")];
for (const current of declared) references.ast.forEachChild(current, child => declared.push(child));
assert.ok(declared.filter(references.ast.is.IsTypeReferenceNode).length > 0);
assert.equal(declared.some(node => references.sourceFacts.getFact(node, sourceMarkerFactKey) !== undefined), false);
const runtime = [references.getSourceFile(entry)];
for (const current of runtime) references.ast.forEachChild(current, child => runtime.push(child));
const values = runtime.filter(references.ast.is.IsPropertyAccessExpression)
  .sort((left, right) => references.ast.authoredRange(left).start - references.ast.authoredRange(right).start);
assert.deepEqual(values.map(node => references.sourceFacts.getFact(node, sourceMarkerFactKey)?.marker), ["load", undefined]);

const program = compile(`
  let x = 12;
  let values = [x];
  const p: m.Ptr<number> = m.addr(x);
  const q = m.alloc<number>(x);
  const bind = m.bind({}, () => x, value => { x = value; });
  const cmp = m.eq(p, q);
  const code = m.hash(q);
  const result = m.load(p);
  m.store(q, result);
  const str = m.project<number, string>(p, x => "" + x, text => +text);
  const raw: m.Raw = m.raw({});
  m.rawEq(raw, raw); m.rawHash(raw);
  m.addr(values[0]);
  m.borrow(x); m.borrowMut(x); m.move(x);
  m.input(p); m.output(x); m.inout(x);
  const shape = m.struct({ first: m.field<number>(), "second": m.field<string>() });
  declare namespace Attributes { type Value = { value: number } }
  const attr = m.attr<Attributes.Value>("hello");
  const initial = m.zero<string>();
  type Callback = m.Callback<[string, number], boolean>;
  const shadow: typeof m.load = m.load;
  shadow(p);
`);
assert.deepEqual(program.extensionDiagnostics.map(issue => issue.message), []);
const { ast, sourceFacts } = program;
const file = program.getSourceFile(entry);
const { checker } = program.getSourceFileQueries(file);
const nodes = [file];
for (const node of nodes) ast.forEachChild(node, child => nodes.push(child));
const text = ast.getSourceText(file);
function source(node) {
  const range = ast.authoredRange(node);
  assert.equal(range.kind, "authored");
  return text.slice(range.start, range.end);
}
function find(predicate, at) {
  const node = nodes.find(node => predicate(node) && source(node) === at);
  assert.ok(node, at);
  return node;
}
const call = at => find(ast.is.IsCallExpression, at);
function fact(at, key) {
  const node = call(at);
  const entry = sourceFacts.getFactEntry(node, key);
  assert.ok(entry, at);
  assert.ok(Object.isFrozen(entry.value));
  return entry.value;
}
for (const node of nodes.filter(ast.is.IsCallExpression)) {
  const ref = ast.as.AsPropertyAccessExpression(ast.callee(node));
  const actual = sourceFacts.getFact(node, pointerOperationFactKey) ?? sourceFacts.getFact(node, rawPointerOperationFactKey);
  const expected = operations[ast.text(ref?.name)];
  if (!actual) {
    assert.ok(!ref || !["address-of", "allocate", "load", "store", "equal-pointer", "hash-pointer",
      "bind-pointer", "project-pointer", "bind-raw-pointer", "equal-raw-pointer", "hash-raw-pointer"].includes(expected), source(node));
    continue;
  }
  assert.equal(actual.operation, expected);
  assert.ok(node === actual.call && actual.resultType === checker.getTypeAtLocation(node));
  if (actual.pointeeType) assert.equal(checker.typeToString(actual.pointeeType), expected === "project-pointer" ? "string" : "number");
}
const load = fact("m.load(p)", pointerOperationFactKey);
assert.ok(load.pointerExpression === ast.arguments(load.call)[0]);
assert.equal(load.explicitPointeeTypeNode, undefined);
const allocation = fact("m.alloc<number>(x)", pointerOperationFactKey);
assert.ok(allocation.explicitPointeeTypeNode === ast.typeArguments(allocation.call)[0]);
assert.equal(sourceFacts.getFact(call("shadow(p)"), pointerOperationFactKey), undefined);
assert.equal(source(fact("m.addr(values[0])", pointerOperationFactKey).storageExpression), "values[0]");
assert.equal(sourceFacts.getFact(find(ast.is.IsTypeReferenceNode, "m.Raw"), rawPointerFactKey).representation, "opaque-identity");
assert.equal(source(sourceFacts.getFact(find(ast.is.IsTypeReferenceNode, "m.Ptr<number>"), pointerFactKey).pointee), "number");
const signature = sourceFacts.getFact(find(ast.is.IsTypeReferenceNode, "m.Callback<[string, number], boolean>"), functionPointerFactKey);
assert.deepEqual(signature.parameters.map(source), ["string", "number"]);
assert.equal(source(signature.result), "boolean");
const record = fact('m.struct({ first: m.field<number>(), "second": m.field<string>() })', structFactKey);
assert.deepEqual(record.fields.map(field => [field.name, source(field.type)]), [["first","number"],["second","string"]]);
assert.ok(Object.isFrozen(record.fields));
assert.equal(fact("m.field<string>()", fieldFactKey).name, "second");
assert.equal(fact('m.attr<Attributes.Value>("hello")', attributeFactKey).attributeName, "Attributes.Value");
assert.equal(source(fact("m.zero<string>()", defaultValueFactKey).type), "string");
assert.equal(fact("m.input(p)", argumentPassingFactKey).mode, "byref-readonly");
assert.equal(fact("m.output(x)", argumentPassingFactKey).mode, "byref-writeonly-must-init");
assert.equal(fact("m.inout(x)", argumentPassingFactKey).mode, "byref-readwrite");
assert.equal(fact("m.borrow(x)", flowStateFactKey).state, "borrowed-shared");
assert.equal(fact("m.borrowMut(x)", flowStateFactKey).state, "borrowed-mut");
assert.equal(fact("m.move(x)", flowStateFactKey).state, "moved");
for (const [sample, code] of [
  ["const value = 3; m.addr(value);", 9901102],
  ["const a: readonly number[] = []; m.addr(a[0]);", 9901102],
  ["const data = { value: 1 } as const; m.addr(data.value);", 9901102],
  ["m.inout(1 + 2);", 9901101],
]) {
  const bad = compile(sample);
  assert.deepEqual(bad.extensionDiagnostics.map(item => item.numericCode), [code]);
  assert.throws(() => bad.sourceFacts, /not published/);
}
console.log("TSTS operations: selected pointers, shape, attributes, references, flow and rejection passed");
