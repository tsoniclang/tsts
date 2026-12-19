import assert from "node:assert/strict";
import { checkProject } from "@tsoniclang/tsts";

const entry = "/app/main.ts";
const syntax = [
  'import { is, type int32, type _, type TypeConstructor } from "@tsonic/types";',
  'type Box<T> = { item: T };',
  'type Twice<F extends TypeConstructor<1>, T> = F<F<T>>;',
  'type Nested = Twice<Box, int32>;',
  'class Pair<L, R> { constructor(readonly first: L, readonly second: R) {} }',
  'declare const value: unknown;',
  'export const matched = is<Pair<int32, _>>(value);',
].join("\r\n");
const declarations = [
  "export type int32 = number;",
  "export type _ = unknown;",
  "export type TypeConstructor<N extends number> = unknown;",
  "export declare function is<T>(value: unknown): value is T;",
].join("\n");
function ordinary(source, noCheck) {
  const result = checkProject({
    currentDirectory: "/app", useCaseSensitiveFileNames: true, includeBundledLibraries: true,
    files: new Map([[entry, source], ["/app/node_modules/@tsonic/types/index.d.ts", declarations]]),
    rootFiles: [entry],
    compilerOptions: { strict: true, module: "esnext", moduleResolution: "bundler", lib: ["es2022"], noCheck },
  });
  assert.equal(result.kind, "program");
  return result.program;
}

const parsed = ordinary(syntax, true);
assert.deepEqual(parsed.diagnostics.map(item => item.code), []);
const file = parsed.getSourceFile(entry);
const { ast } = parsed;
assert.equal(ast.getSourceText(file), syntax);
const calls = [];
function inspect(node) {
  if (ast.is.IsCallExpression(node)) calls.push(node);
  ast.forEachChild(node, inspect);
}
function text(node) {
  const range = ast.authoredRange(node);
  assert.equal(range.kind, "authored");
  return syntax.slice(range.start, range.end);
}
inspect(file);
assert.deepEqual(calls.map(text), ["is<Pair<int32, _>>(value)"]);
const args = ast.typeArguments(calls[0]);
assert.deepEqual(args.map(text), ["Pair<int32, _>"]);
assert.deepEqual(ast.typeArguments(args[0]).map(text), ["int32", "_"]);
const stock = ordinary(syntax, false);
assert.deepEqual(stock.diagnostics.map(item => item.code), [2315, 2315, 2314]);
const malformed = ordinary(syntax.replace("F<F<T>>", "F<F<T>"), true);
assert.deepEqual(malformed.diagnostics.map(item => item.code), [1005]);
console.log("syntax=pass (unchanged TypeScript grammar, distinct checker verdict)");
