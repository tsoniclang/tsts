import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { KindSourceFile, KindIdentifier, NodeFlagsConst } from "@tsoniclang/tsts";
import { checkProject, createTargetAst, defaultTargetAstEncodingLimits, TargetAstEncodingError } from "@tsoniclang/tsts";

function compile(text, options = {}) {
  const entry = "/work/index.ts";
  const result = checkProject({
    currentDirectory: "/work", rootFiles: [entry], useCaseSensitiveFileNames: true,
    includeBundledLibraries: true, files: new Map([[entry, text]]),
    compilerOptions: { lib: ["es5"], strict: true, module: "esnext", target: "esnext", ...options },
  });
  assert.equal(result.kind, "program");
  return result.program;
}

function program(text) {
  const checked = compile(text);
  assert.deepEqual(checked.diagnostics.map(item => item.code), []);
  return checked;
}

const source = 'export const café = "🪶"; export function get() { return café; }';
const checked = program(source);
const file = checked.getSourceFile("/work/index.ts");
assert.throws(() => createTargetAst(checked), /exact/);
const target = createTargetAst(checked.ast);
assert.equal(target.ast.getFileName(file), checked.ast.getFileName(file));
assert.equal(target.ast.statements(file)[0] === checked.ast.statements(file)[0], true);
assert.equal(checked.ast.kind(file), KindSourceFile);
const declarationList = checked.ast.as.AsVariableStatement(checked.ast.as.AsSourceFile(file).Statements.Nodes[0]).DeclarationList;
assert.ok(checked.ast.as.AsVariableDeclarationList(declarationList).Flags & NodeFlagsConst);
const unchanged = target.transform(file, (_source, updated) => updated);
assert.ok(unchanged === file);
let name;
const result = target.transform(file, (original, updated, factory) => {
  if (!checked.ast.is.IsIdentifier(original) || checked.ast.text(original) !== "café") return updated;
  assert.equal(checked.ast.kind(original), KindIdentifier);
  name = factory.createIdentifier("rewritten");
  return name;
});
assert.ok(result !== file && name !== undefined);
assert.equal(checked.ast.getSourceText(file), source);
assert.throws(() => checked.getSourceFileQueries(file).checker.getSymbolAtLocation(name), /exact/);
const encoded = target.encode(result);
assert.equal(encoded[3], 10);
assert.throws(() => target.encode(result, { ...defaultTargetAstEncodingLimits, maximumEncodedBytes: encoded.length-1 }), /encoded size/);
assert.deepEqual(target.encode(result, { ...defaultTargetAstEncodingLimits, maximumEncodedBytes: encoded.length }), encoded);
function print(encoded) {
  const header = Buffer.alloc(16);
  header.write("TSTSPR01");
  header.writeUInt32LE(1, 8);
  header.writeUInt32LE(encoded.byteLength, 12);
  const response = spawnSync(process.argv[2], process.argv.slice(3), { input: Buffer.concat([header, encoded]) });
  assert.equal(response.status, 0, response.stderr?.toString().slice(0,400));
  assert.equal(response.stdout.toString('ascii',0,8), "TSTSPR02");
  assert.equal(response.stdout.readUInt32LE(8), 1);
  assert.equal(response.stdout.readUInt32LE(12), response.stdout.length-16);
  return response.stdout.toString("utf8", 16);
}
const text = print(encoded);
assert.match(text, /const rewritten/);
assert.match(text, /return rewritten/);
program(text);

assert.throws(() => createTargetAst({ ...checked.ast }), /exact/);
assert.throws(() => createTargetAst(compile("missing;").ast), /checked/);
assert.throws(() => createTargetAst(compile(source, { noCheck: true }).ast), /checked/);
assert.throws(() => createTargetAst(checked.ast).encode(result), /exact/);
assert.throws(() => createTargetAst(checked.ast).ast.statements(result), /exact/);
assert.equal(checked.ast.ownsNode(name), false);
assert.equal(target.ast.ownsNode(name), true);
assert.equal(target.ast.ownsNode(file), true);
assert.equal(checked.ast.ownsNode(checked.getSourceFileQueries(file).checker.getTypeAtLocation(declarationList)), false);
assert.throws(() => checked.ast.kind(name), /exact/);
assert.throws(() => checked.ast.statements(result), /exact/);
assert.throws(() => target.transform(file, (node, updated) => node === file ? name : updated), /source file/);
assert.throws(() => target.transform(file, (node, updated) => node === file ? undefined : updated), /source file/);
let escaped;
target.transform(file, (_node, updated, factory) => {
  escaped = factory;
  return updated;
});
assert.throws(() => escaped.createIdentifier("late"), /scope/);
const second = target.transform(result, (_input, updated) => updated);
assert.equal(second === result, true);
assert.deepEqual(target.encode(second), encoded);
assert.throws(() => target.encode(file, { ...defaultTargetAstEncodingLimits, maximumDepth: 1 }), /depth/);
assert.throws(() => target.encode(file, { ...defaultTargetAstEncodingLimits, maximumNodeRows: 1 }), /node rows/);
assert.throws(() => target.encode(file, { ...defaultTargetAstEncodingLimits, maximumExtendedWords: 19 }), /extended-data/);
assert.throws(() => target.encode(file, { ...defaultTargetAstEncodingLimits, maximumStringCount: 1 }), /strings/);
assert.throws(() => target.encode(file, { ...defaultTargetAstEncodingLimits, maximumSingleStringBytes: 1 }), /per-string/);
assert.throws(() => target.encode(file, { ...defaultTargetAstEncodingLimits, extra: 1 }), TargetAstEncodingError);
assert.throws(() => target.encode(file, { ...defaultTargetAstEncodingLimits, get maximumDepth() { assert.fail(); } }), /data field/);
const literals = program([
  '/// <reference lib="es5" />',
  'export class Example { #x = 0x2a; get value() { return this.#x; } }',
  'export const value = [1n, /hello/u, `raw`, `α${3}β${4}ω`];',
  'export function f(n: number) { switch (n) { case 1: return "a"; default: return "b"; } }',
].join("\n"));
const syntax = createTargetAst(literals.ast);
const other = literals.getSourceFile("/work/index.ts");
assert.throws(() => syntax.transform(other, () => name), /exact/);
assert.throws(() => syntax.encode(other, { ...defaultTargetAstEncodingLimits, maximumStructuredBytes: 1 }), /structured-data/);
const printed = print(syntax.encode(other));
assert.match(printed, /#x/);
assert.match(printed, /1n/);
assert.match(printed, /hello/);
assert.match(printed, /default:/);
program(printed);
const typed = program('export function id<T>(value: T): T { return value; } export const answer = id<number>(41);');
const original = typed.getSourceFile("/work/index.ts");
const [fn, statement] = typed.ast.statements(original);
assert.equal(typed.ast.kindName(fn), "KindFunctionDeclaration");
assert.equal(typed.ast.hasModifierKind(fn, "export"), true);
assert.equal(typed.ast.variableDeclarationKind(statement), "const");
assert.equal(typed.ast.text(typed.ast.name(fn)), "id");
assert.equal(typed.ast.typeParameters(fn).length, 1);
assert.equal(typed.ast.parameters(fn).length, 1);
const declaration = typed.ast.as.AsVariableDeclarationList(typed.ast.as.AsVariableStatement(statement).DeclarationList)
  .Declarations.Nodes[0];
const invocation = typed.ast.as.AsVariableDeclaration(declaration).Initializer;
const call = typed.ast.as.AsCallExpression(invocation);
assert.equal(typed.ast.as.AsNewExpression(invocation), undefined);
assert.ok(call.node === invocation);
assert.equal(typed.ast.text(call.Expression), "id");
assert.equal(call.TypeArguments.Nodes.length, 1);
assert.equal(typed.ast.text(call.Arguments.Nodes[0]), "41");
assert.ok(typed.ast.getSourceFile(call.Expression) === original);
assert.ok(typed.ast.arguments(invocation)[0] === call.Arguments.Nodes[0]);
const lowering = createTargetAst(typed.ast);
const library = typed.sourceFiles.find(item => item !== original);
const foreign = typed.ast.as.AsSourceFile(library).Statements;
const lowered = lowering.transform(original, (input, updated, factory) => {
  if (input !== invocation) return updated;
  const argument = factory.createNumericLiteral("42", 0);
  assert.throws(() => factory.createNodeList([name]), /exact/);
  assert.throws(() => factory.createNodeList([library]), /this file/);
  assert.throws(() => factory.createBlock(foreign, true), /this file/);
  assert.throws(() => factory.createNodeList([undefined]), /list entry/);
  assert.throws(() => factory.updateCallExpression(argument), /CallExpression/);
  assert.throws(() => factory.createCallExpression(undefined), /Expression/);
  assert.throws(() => factory.updateCallExpression(input, call.Expression, undefined, undefined, { Nodes: [] }, 0), /node list/);
  assert.throws(() => factory.updateCallExpression(input, call.Expression, undefined, undefined, undefined, 0), /Arguments/);
  return factory.updateCallExpression(input, call.Expression, call.QuestionDotToken, call.TypeArguments,
    factory.createNodeList([argument]), call.Flags);
});
const output = print(lowering.encode(lowered));
assert.match(output, /id<number>\(42\)/);
assert.match(print(lowering.encode(original)), /id<number>\(41\)/);
program(output);
console.log("TSTS target AST: checked identity, transformations, printer roundtrip and budgets passed");
