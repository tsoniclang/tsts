import assert from "node:assert/strict";
import {
  canonicalIdentityFactKey, checkProject, createSourceSemanticsExtension, sourceMarkerFactKey, sourcePrimitiveFactKey,
} from "@tsoniclang/tsts";

const module = {
  moduleSpecifier: "physical-marker", packageName: "physical-marker", packageVersion: "1.0.0",
  exports: [
    { kind: "call-marker", exportName: "struct", marker: "struct" },
    { kind: "call-marker", exportName: "field", marker: "field" },
    { kind: "source-primitive", exportName: "word", primitive: "int32", runtimeBase: "number", signed: true, width: 32 },
    { kind: "type-marker", exportName: "P", marker: "pointer" },
  ],
};
const plugin = createSourceSemanticsExtension({ modules: [module] });
const bindings = checkProject({
  currentDirectory: "/src", useCaseSensitiveFileNames: true, includeBundledLibraries: true,
  rootFiles: ["/src/main.ts"], files: new Map([
    ["/src/main.ts", [
      'import type * as base from "./source";',
      'import type { word as direct } from "./source";',
      'import type { word as indirect } from "./barrel";',
      'import type { word as foreign } from "./foreign";',
      'type word = number;',
      'export type T = [base.word, direct, indirect, foreign, word];',
    ].join("\n")],
    ["/src/barrel.ts", 'export type { word } from "./source";'],
    ["/src/source.ts", 'export type word = number;'],
    ["/src/foreign.ts", 'export type word = number;'],
  ]),
  compilerOptions: { module: "esnext", moduleResolution: "bundler", strict: true, lib: ["es5"] },
  extensions: [createSourceSemanticsExtension({ modules: [{ moduleSpecifier: "./source", exports: [module.exports[2]] }] })],
}).program;
assert.deepEqual(bindings.diagnostics.map(item => item.message), []);
assert.deepEqual(bindings.extensionDiagnostics.map(item => item.message), []);
const references = [bindings.getSourceFile("/src/main.ts"), bindings.getSourceFile("/src/barrel.ts")];
for (const node of references) bindings.ast.forEachChild(node, child => references.push(child));
const role = node => bindings.sourceFacts.getFact(node, sourcePrimitiveFactKey)?.kind;
const identity = node => bindings.sourceFacts.getFact(node, canonicalIdentityFactKey);
const namespace = identity(references.find(bindings.ast.is.IsNamespaceImport));
assert.equal(namespace?.kind, "module");
const uses = references.filter(bindings.ast.is.IsTypeReferenceNode);
assert.deepEqual(uses.map(role), ["int32", "int32", "int32", undefined, undefined]);
for (const use of uses.slice(0, 3)) {
  const selected = identity(use);
  assert.equal(selected?.kind, "export");
  assert.equal(selected.id, "./source::word");
  assert.ok(selected.module === namespace.module && selected.symbol === identity(uses[0]).symbol);
}
assert.equal(identity(uses[3]), undefined);
assert.equal(identity(uses[4]), undefined);
assert.equal(role(bindings.ast.as.AsQualifiedName(bindings.ast.typeReferenceName(uses[0])).Right), "int32");
assert.deepEqual(references.filter(bindings.ast.is.IsImportSpecifier).map(role), ["int32", "int32", undefined]);
assert.deepEqual(references.filter(bindings.ast.is.IsExportSpecifier).map(role), ["int32"]);
const combined = checkProject({
  currentDirectory: "/src", useCaseSensitiveFileNames: true, includeBundledLibraries: true,
  compilerOptions: { module: "esnext", moduleResolution: "bundler", strict: true, lib: ["es5"] },
  files: new Map([
    ["/src/use.ts", 'import { Text } from "./same"; export const result:Text = Text("ok");'],
    ["/src/same.d.ts", 'export type Text = string; export declare function Text(value: string): Text;'],
  ]),
  rootFiles: ["/src/use.ts"],
  extensions: [createSourceSemanticsExtension({ modules: [{ moduleSpecifier: "./same", exports: [
    { kind: "call-marker", exportName: "Text", marker: "js-string" },
    { kind: "type-marker", exportName: "Text", marker: "js-string" },
  ] }] })],
});
assert.equal(combined.kind, "program");
assert.deepEqual(combined.program.diagnostics.map(issue => issue.message), []);
assert.deepEqual(combined.program.extensionDiagnostics.map(issue => issue.message), []);
const same = combined.program;
const occurrences = [same.getSourceFile("/src/use.ts")];
for (const current of occurrences) same.ast.forEachChild(current, child => occurrences.push(child));
const sameName = occurrences.filter(node => same.ast.is.IsIdentifier(node) && same.ast.text(node) === "Text");
assert.deepEqual(sameName.map(node => same.sourceFacts.getFact(node, sourceMarkerFactKey)?.kind),
  [undefined, "type-marker", "call-marker"]);
assert.throws(() => createSourceSemanticsExtension({ modules: [{ ...module, exports: module.exports.concat(module.exports) }] }),
  /Duplicate source export/);
const declarations = "export declare function struct<T>(value: T): T; export declare function field<T>(): T; export type word = number; export type P<T> = { value: T };";
const entry = "/src/entry.ts";
const root = "/src/node_modules/physical-marker/";
function run(imports, shape, field, name, version, redirect) {
  const text = imports + "\n" + [
    "const fake: typeof " + field + " = " + field + ";",
    "export const s = (" + shape + ")({ flag: " + field + "<boolean>() });",
    "export const ordinary = fake<boolean>();",
    'export type Word = import("physical-marker").word;',
    'export type Ptr = import("physical-marker").P<number>;',
    'export const unrelated = "physical-marker";',
  ].join("\n");
  const result = checkProject({
    currentDirectory: "/src", useCaseSensitiveFileNames: true, includeBundledLibraries: true,
    compilerOptions: {
      module: "esnext", moduleResolution: "bundler", target: "es2022", lib: ["es5"], strict: true,
      ...(redirect ? { paths: { "physical-marker": ["./impostor.d.ts"] } } : {}),
    },
    rootFiles: [entry], files: new Map([
      [entry, text], ["/src/barrel.ts", 'export { struct, field } from "physical-marker";'],
      [root + "package.json", JSON.stringify({ name, version, type: "module", exports: { ".": "./index.d.ts" } })],
      [root + "index.d.ts", declarations], ["/src/impostor.d.ts", declarations],
    ]),
    extensions: [plugin],
  });
  assert.equal(result.kind, "program");
  const { ast, sourceFacts, diagnostics, extensionDiagnostics } = result.program;
  assert.deepEqual(diagnostics.map(issue => issue.message), []);
  assert.deepEqual(extensionDiagnostics, []);
  assert.ok(sourceFacts);
  const nodes = [result.program.getSourceFile(entry)];
  for (const node of nodes) ast.forEachChild(node, child => nodes.push(child));
  const calls = nodes.filter(ast.is.IsCallExpression);
  assert.equal(calls.length, 3);
  const genuine = name === module.packageName && version === module.packageVersion && !redirect;
  const markers = calls.map(node => sourceFacts.getFact(node, sourceMarkerFactKey)?.marker).filter(Boolean).sort();
  assert.deepEqual(markers, genuine ? ["field", "struct"] : []);
  for (const call of calls) {
    const range = ast.authoredRange(call);
    if (text.slice(range.start, range.end).startsWith("fake")) assert.equal(sourceFacts.getFact(call, sourceMarkerFactKey), undefined);
  }
  const types = nodes.filter(ast.is.IsImportTypeNode);
  assert.equal(types.length, 2);
  assert.deepEqual(types.map(node => sourceFacts.getFact(node, sourcePrimitiveFactKey)?.kind).filter(Boolean),
    genuine ? ["int32"] : []);
  assert.deepEqual(types.map(node => sourceFacts.getFact(node, sourceMarkerFactKey)?.marker).filter(Boolean),
    genuine ? ["pointer"] : []);
}

for (const [imports, shape, field] of [
  ['import { struct as build, field } from "physical-marker";', "build", "field"],
  ['import * as native from "physical-marker";', "native.struct", "native.field"],
  ['import { struct, field } from "./barrel";', "struct", "field"],
]) {
  run(imports, shape, field, "physical-marker", "1.0.0", false);
  run(imports, shape, field, "different", "1.0.0", false);
  run(imports, shape, field, "physical-marker", "2.0.0", false);
  run(imports, shape, field, "physical-marker", "1.0.0", true);
}
console.log("source_semantics=pass (12 combinations of aliases, namespaces, re-exports, impostors and versions)");
