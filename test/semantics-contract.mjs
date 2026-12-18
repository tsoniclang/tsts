import assert from "node:assert/strict";
import {
  checkProject, createSourceSemanticsExtension, sourceCallMarkerFactKey, sourcePrimitiveFactKey, sourceTypeMarkerFactKey,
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
  const markers = calls.map(node => sourceFacts.getFact(node, sourceCallMarkerFactKey)?.marker).filter(Boolean).sort();
  assert.deepEqual(markers, genuine ? ["field", "struct"] : []);
  for (const call of calls) {
    const range = ast.authoredRange(call);
    if (text.slice(range.start, range.end).startsWith("fake")) assert.equal(sourceFacts.getFact(call, sourceCallMarkerFactKey), undefined);
  }
  const types = nodes.filter(ast.is.IsImportTypeNode);
  assert.equal(types.length, 2);
  assert.deepEqual(types.map(node => sourceFacts.getFact(node, sourcePrimitiveFactKey)?.kind).filter(Boolean),
    genuine ? ["int32"] : []);
  assert.deepEqual(types.map(node => sourceFacts.getFact(node, sourceTypeMarkerFactKey)?.marker).filter(Boolean),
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
