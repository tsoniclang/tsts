import assert from "node:assert/strict";
import {
  checkProject, TstsSourceProviderContractVersion, createSourceSemanticsExtension,
  argumentPassingFactKey, sourceMarkerFactKey, providerTypeFamilyFactKey, providerVirtualDeclarationFactKey,
} from "@tsoniclang/tsts";

const entry = "/project/index.ts";
const layout = "@gotots/abi/layout.js";
const types = "@tsonic/core/types.js";
const calls = "@fixture/calls";
const layouts = ["little32", "little64", "big32", "big64"];
const files = new Map([[entry, [
  'import { little64 } from "@gotots/abi/layout.js";',
  'import { select } from "@fixture/calls";',
  'import { little32 } from "./reexport";',
  'export const actual: string = select(little64).label;',
  'export const second: string = little32.label;',
].join("\n")], ["/project/reexport.ts", 'export { little32 } from "@gotots/abi/layout.js";']]);
const root = "tsts-provider://tests/";
const uri = specifier => root + encodeURIComponent(specifier) + ".d.ts";
const input = {
  currentDirectory: "/project", useCaseSensitiveFileNames: true, includeBundledLibraries: true,
  rootFiles: [entry], files,
  compilerOptions: { strict: true, module: "esnext", moduleResolution: "bundler", lib: ["es5"] },
};
const declarations = new Map([
  [layout, {
    imports: [{ moduleSpecifier: types, namedImports: [{ exportedName: "DataLayout", kind: "type" }], typeOnly: true }],
    exports: layouts.map(name => ({
      name, id: name, kind: "value", type: { kind: "provider-ref", moduleSpecifier: types, exportName: "DataLayout" },
    })),
  }],
  [types, {
    exports: [{
      id: "layout", name: "DataLayout", kind: "interface",
      members: [{ name: "label", id: "label", kind: "property", readonly: true, type: { kind: "string" } }],
    }],
  }],
  [calls, { exports: [{
    id: "selectFn", name: "select", kind: "function", signatures: [{
      id: "call", typeParameters: [{ name: "T" }],
      parameters: [{ name: "value", passingMode: "by-value", type: { kind: "type-parameter", name: "T" } }],
      returnType: { kind: "type-parameter", name: "T" },
    }],
  }] }],
]);
const seen = [];
const provider = {
  identity: { id: "fixture", version: "1", extensionContractVersion: TstsSourceProviderContractVersion },
  declarationMaterialization: "complete",
  ownsModule(specifier) { return { kind: declarations.has(specifier) ? "owned" : "unowned" }; },
  resolveModule(moduleSpecifier) {
    return { kind: "virtual", moduleSpecifier, providerModuleId: moduleSpecifier, virtualFileName: uri(moduleSpecifier) };
  },
  getDeclarationModel({ moduleSpecifier, providerModuleId }, request) {
    assert.equal(request.materialization.kind, "complete");
    seen.push(moduleSpecifier);
    return { moduleSpecifier, providerModuleId, ...declarations.get(moduleSpecifier) };
  },
};
let register;
function extension(candidate) {
  return {
    identity: { id: candidate.identity.id, version: "1" },
    initialize(context) {
      register = context.registerSourceDeclarationProvider;
      assert.equal(register(candidate), true);
    },
  };
}
function run(extensions, options = {}) {
  const result = checkProject({ ...input, ...options, extensions });
  assert.equal(result.kind, "program");
  return result.program;
}
const semantics = createSourceSemanticsExtension({ modules: [{
  moduleSpecifier: calls, exports: [{ kind: "call-marker", marker: "struct", exportName: "select" }],
}] });
const program = run([extension(provider), semantics]);
assert.deepEqual(program.extensionDiagnostics.map(item => item.message), []);
assert.deepEqual(program.diagnostics.map(item => item.message), []);
assert.deepEqual(seen.sort(), [layout, calls, types].sort());
assert.throws(() => register(provider), /closed/);
const ast = program.ast;
const main = program.getSourceFile(entry);
assert.ok(main);
assert.equal(program.getProviderDocument(main), undefined);
const library = program.resolveModuleSourceFile(ast.imports(main)[0]);
assert.ok(library && library === program.getSourceFile(uri(layout)));
const document = program.getProviderDocument(library);
assert.ok(program.sourceFacts.getVirtualDeclarationDocument(uri(layout)) === document);
assert.equal(program.sourceFacts.getVirtualDeclarationDocument(entry), undefined);
assert.equal(document.provider.id, "fixture");
assert.equal(document.registrarExtensionId, "fixture");
assert.equal(document.sourceText, ast.getSourceText(library));
assert.deepEqual(document.declarationModel.exports.map(row => row.id), layouts);
assert.ok(Object.isFrozen(document.declarationModel.exports[0]));
const { checker } = program.getSourceFileQueries(main);
const nodes = [main];
for (const node of nodes) ast.forEachChild(node, child => nodes.push(child));
const invocation = nodes.find(ast.is.IsCallExpression);
assert.equal(program.sourceFacts.getFact(invocation, sourceMarkerFactKey)?.marker, "struct");
const declaration = checker.getSignatureDeclaration(checker.getResolvedCallInfo(invocation).selectedSignature);
assert.equal(program.sourceFacts.getFact(declaration, providerVirtualDeclarationFactKey)?.signatureId, "call");
const parameter = ast.parameters(declaration)[0];
for (const subject of [parameter, checker.getSymbolAtLocation(ast.name(parameter))]) {
  assert.equal(program.sourceFacts.getFact(subject, argumentPassingFactKey)?.mode, "by-value");
}
const access = nodes.find(ast.is.IsPropertyAccessExpression);
const property = checker.getSymbolAtLocation(access);
for (const subject of [property, checker.getPrimarySymbolDeclaration(property)]) {
  assert.equal(program.sourceFacts.getFact(subject, providerVirtualDeclarationFactKey)?.memberId, "label");
}
const selected = checker.getAliasedSymbol(checker.getSymbolAtLocation(ast.callee(invocation)));
const fact = program.sourceFacts.getFact(selected, providerVirtualDeclarationFactKey);
assert.equal(fact?.exportId, "selectFn");
assert.equal(fact.providerModuleId, calls);

const materialized = [];
const typedProvider = {
  ...provider,
  getDeclarationModel(resolution, request) {
    const model = provider.getDeclarationModel(resolution, request);
    if (resolution.moduleSpecifier !== calls) return model;
    return { ...model, exports: [...model.exports,
      { kind: "type", id: "word", name: "Word", type: { kind: "source-primitive", name: "int32" } },
      { kind: "value", id: "invoke", name: "invoke", type: {
        kind: "function", id: "invokeCall", parameters: [{ name: "word", type: { kind: "number" } }],
        returnType: { kind: "source-primitive", name: "int64" },
      } },
    ] };
  },
};
const typed = run([{ ...extension(typedProvider), providerExportMaterialized(event) { materialized.push(event); } }]);
assert.deepEqual(typed.extensionDiagnostics.map(issue => issue.message), []);
assert.deepEqual(typed.diagnostics.map(issue => issue.message), []);
assert.equal(materialized.length, 8);
const originalTypes = materialized.flatMap(item => item.sourcePrimitives);
assert.deepEqual(originalTypes.map(item => item.primitive), ["int32", "int64"]);
for (const item of materialized) {
  const declaration = typed.sourceFacts.getFact(item.symbol, providerVirtualDeclarationFactKey);
  assert.deepEqual(declaration, item.declaration);
}
const functionSource = typed.getSourceFile(uri(calls));
const positions = [functionSource];
for (const position of positions) typed.ast.forEachChild(position, child => positions.push(child));
assert.equal(positions.filter(position =>
  typed.sourceFacts.getFact(position, providerVirtualDeclarationFactKey)?.signatureId === "invokeCall").length, 1);
assert.equal(materialized[0].facts.set(main, providerVirtualDeclarationFactKey, fact), "sealed");
const source = run([extension(provider)], { files: new Map([...files, [entry, 'import { little64 } from "@gotots/abi/layout.js"; const value: number = little64.label;']]) });
assert.ok(source.diagnostics.some(item => item.code === 2322));
assert.throws(() => source.sourceFacts, /not published/);
assert.throws(() => source.getProviderDocument(library), /source file/);

function refused(change, expected, options) {
  const result = run([extension({ ...provider, ...change })], options);
  assert.throws(() => result.sourceFacts, /not published/);
  assert.ok(result.extensionDiagnostics.some(issue => expected.test(issue.message)),
    JSON.stringify(result.extensionDiagnostics.map(item => item.message)));
}
const collision = run([extension(provider), extension({ ...provider, identity: { ...provider.identity, id: "other" } })]);
assert.ok(collision.extensionDiagnostics.some(item => item.message.includes("Competing")));
assert.throws(() => collision.sourceFacts, /not published/);
refused({ identity: { ...provider.identity, extensionContractVersion: "wrong" } }, /Invalid or duplicate/);
refused({ resolveModule: specifier => ({ ...provider.resolveModule(specifier), moduleSpecifier: "other" }) }, /Invalid provider resolution/);
refused({ getDeclarationModel: (...args) => ({ ...provider.getDeclarationModel(...args), providerModuleId: "other" }) }, /module-identity/);
refused({ getDeclarationModel: (...args) => ({ ...provider.getDeclarationModel(...args), imports: [] }) }, /reference-binding/);
refused({}, /Duplicate source/, { files: new Map([...files, [uri(layout), "export {};"]]) });
const loop = { kind: "array" };
loop.elementType = loop;
refused({ getDeclarationModel: (...args) => ({ ...provider.getDeclarationModel(...args),
  exports: [{ kind: "value", name: "bad", id: "bad", type: loop }] }) }, /cycle/);
let opens = 0;
const once = run([extension({ ...provider, getDeclarationModel(...args) {
  const model = provider.getDeclarationModel(...args);
  let read = false;
  return { ...model, get exports() {
    if (read) throw new Error("Read twice");
    read = true;
    opens++;
    return model.exports;
  } };
} })]);
assert.deepEqual(once.extensionDiagnostics.map(issue => issue.message), []);
assert.deepEqual(once.diagnostics.map(issue => issue.message), []);
assert.equal(opens, 3);
refused({ getDeclarationModel: (...args) => ({ ...provider.getDeclarationModel(...args),
  get exports() { throw new Error("unavailable"); } }) }, /shape/);
refused({ getDeclarationModel: (...args) => ({ ...provider.getDeclarationModel(...args),
  exports: [{ id: "bad", name: "bad", kind: "value", type: { kind: "type-parameter", name: "T" } }] }) }, /scope/);
let shared = { kind: "number" };
for (let depth = 0; depth < 19; depth++) shared = { kind: "tuple", elementTypes: [shared, shared] };
refused({ getDeclarationModel: (...args) => ({ ...provider.getDeclarationModel(...args),
  exports: [{ kind: "type", name: "large", id: "large", type: shared }] }) }, /complexity/);
const generic = run([extension({
  ...provider,
  getDeclarationModel(resolution, request) {
    const model = provider.getDeclarationModel(resolution, request);
    if (resolution.moduleSpecifier !== types) return model;
    return { ...model, exports: [...model.exports,
      { id: "Task_1", name: "Task_1", kind: "class", typeParameters: [{ name: "T" }],
        sourceTypeFamily: { exportName: "Task", typeArgumentCount: 1 } },
      { id: "Task", name: "Task", kind: "class",
        sourceTypeFamily: { exportName: "Task", typeArgumentCount: 0 } },
    ] };
  },
})]);
assert.deepEqual(generic.extensionDiagnostics.map(item => item.message), []);
assert.deepEqual(generic.diagnostics.map(item => item.message), []);
const familyFile = generic.getSourceFile(uri(types));
const familyChecker = generic.getSourceFileQueries(familyFile).checker;
const group = familyChecker.getExportsOfModule(familyChecker.getSymbolAtLocation(familyFile))
  .find(item => familyChecker.getSymbolName(item) === "Task");
assert.ok(group);
const family = generic.sourceFacts.getFact(group, providerTypeFamilyFactKey);
assert.equal(family.exportName, "Task");
assert.deepEqual(family.variants.map(item => [item.sourceTypeArgumentCount, item.declaration.exportId]),
  [[0, "Task"], [1, "Task_1"]]);
assert.ok(Object.isFrozen(family.variants) && family.variants.every(item => Object.isFrozen(item.declaration)));
assert.equal(program.sourceFacts.getFact(group, providerTypeFamilyFactKey), undefined);
const broad = { specifierPrefix: "@gotots/", providerId: "other" };
const narrow = { specifierPrefix: "@gotots/abi/", providerId: "fixture" };
const match = run([extension(provider)], { requiredProviderModules: [broad, narrow] });
assert.deepEqual(match.extensionDiagnostics, []);
assert.deepEqual(match.diagnostics.map(item => item.code), []);
const foreign = run([extension(provider)], { requiredProviderModules: [broad] });
assert.ok(foreign.extensionDiagnostics.some(item => item.numericCode === 9000016));
assert.equal(foreign.getSourceFile(uri(layout)), undefined);
assert.throws(() => foreign.sourceFacts, /not published/);
assert.throws(() => run([], { requiredProviderModules: [broad, { ...broad, providerId: "fixture" }] }), /Conflicting provider/);
console.log("source_providers=pass (shared physical and virtual checking, ABI layouts, type refs, exports, identity and refusal)");
