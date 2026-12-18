import assert from "node:assert/strict";
import { checkProject } from "@tsoniclang/tsts";

const file = "/calls.ts";
function inspect(text, options = {}) {
  const result = checkProject({
    currentDirectory: "/", useCaseSensitiveFileNames: true, includeBundledLibraries: true, rootFiles: [file],
    compilerOptions: { strict: true, module: "esnext", target: "es2022", lib: ["es5"], ...options },
    files: new Map([[file, text]]),
  });
  assert.equal(result.kind, "program");
  const { program } = result;
  const root = program.getSourceFile(file);
  const { checker, ast } = program.getSourceFileQueries(root);
  const calls = [];
  function visit(node) {
    if (ast.is.IsCallExpression(node) || ast.is.IsNewExpression(node)) calls.push(node);
    ast.forEachChild(node, visit);
  }
  visit(root);
  function source(node) {
    const range = ast.authoredRange(node);
    assert.equal(range.kind, "authored");
    return text.slice(range.start, range.end).trim();
  }
  return { program, checker, calls, source, ast };
}

const { checker, calls, source, ast, program } = inspect(`
  declare function identity<T>(x: T, count?: number): T;
  declare function rest(first: string, ...more: number[]): void;
  declare const values: number[];
  declare const tuple: [string, number];
  declare const optional: { f(n: number): 1; f(n: string): 2 } | undefined;
  declare class Box<T> { readonly value: T; constructor(value: T); }
  declare const dynamic: any;
  const alias = identity;
  const table = [identity] as const;
  identity(1);
  alias<string>("x");
  rest(...tuple, 3);
  rest("ok", ...values);
  optional?.f("s");
  table[0](false);
  new Box(true);
  dynamic(1, "s");
  rest(...([] as const), "value");
`);
assert.deepEqual(program.diagnostics.map(issue => issue.message), []);
assert.equal(calls.length, 9);
const selected = calls.map(node => {
  const value = checker.getResolvedCallInfo(node);
  assert.ok(value && value.call === node, source(node));
  assert.ok(Object.isFrozen(value) && Object.isFrozen(value.sourceArgumentBindings));
  assert.ok(value.sourceResultType === checker.getTypeAtLocation(node));
  let reads = 0;
  const complete = checker.getResolvedCallInfo(node, () => { reads++; return null; });
  assert.ok(complete.kind === "complete" && complete.value.selectedSignature === value.selectedSignature);
  for (let limit = 0; limit < reads; limit++) {
    const stop = {};
    let counter = 0;
    const denied = checker.getResolvedCallInfo(node, () => counter++ === limit ? stop : null);
    assert.ok(denied.kind === "refused" && denied.stop === stop);
    assert.equal(counter, limit + 1);
  }
  return value;
});
const [inferred, explicit, spread, sequence, optional, element, constructor, dynamic, empty] = selected;
const [inference] = inferred.sourceSelectedMethodTypeArguments;
assert.equal(inference.typeParameterName, "T");
assert.equal(inference.explicitTypeNode, undefined);
assert.ok(inference.selectedType === checker.getReturnTypeOfSignature(inferred.selectedSignature));
assert.ok(inference.selectedType === inferred.sourceSelectedSignatureParameters[0].selectedType);
assert.equal(checker.typeToString(inferred.sourceResultType), "1");
assert.ok(inferred.sourceCallee.selectedDeclaration === checker.getSignatureDeclaration(inferred.selectedSignature));
const [choice] = explicit.sourceSelectedMethodTypeArguments;
assert.equal(source(choice.explicitTypeNode), "string");
assert.equal(checker.typeToString(choice.selectedType), "string");
assert.equal(source(explicit.sourceCallee.selectedDeclaration), "alias = identity");
assert.ok(explicit.sourceCallee.selectedDeclaration !== checker.getSignatureDeclaration(explicit.selectedSignature));
assert.deepEqual(explicit.sourceSelectedSignatureParameters.map(parameter =>
  [parameter.parameterName, checker.typeToString(parameter.selectedType), parameter.acceptsOmission, parameter.rest]),
  [["x", "string", false, false], ["count", "number | undefined", true, false]]);
assert.deepEqual(spread.sourceArgumentBindings.map(binding => [
  binding.sourceArgumentIndex, binding.effectiveArgumentIndex, binding.sourceParameterIndex, binding.sourceForm,
  binding.spreadElementIndex, binding.sourceParameterForm, checker.typeToString(binding.selectedParameterType),
]), [
  [0, 0, 0, "spread-element", 0, "parameter", "string"],
  [0, 1, 1, "spread-element", 1, "rest-element", "number"],
  [1, 2, 1, "value", undefined, "rest-element", "number"],
]);
assert.equal(checker.typeToString(spread.sourceArgumentBindings[1].selectedArgumentType), "number");
assert.equal(source(spread.sourceArguments[0].expression), "...tuple");
assert.equal(sequence.sourceArgumentBindings[1].sourceForm, "spread-sequence");
assert.equal(sequence.sourceArgumentBindings[1].sourceParameterForm, "rest-sequence");
assert.equal(checker.typeToString(sequence.sourceArgumentBindings[1].selectedParameterType), "number[]");
assert.ok(optional.optionalChain && optional.sourceReceiver === optional.sourceCalleeAccess.receiver);
assert.equal(source(optional.sourceReceiver.expression), "optional");
assert.equal(optional.sourceCalleeAccess.kind, "property");
assert.equal(source(optional.sourceCallee.selectedDeclaration), "f(n: string): 2");
assert.equal(element.sourceCalleeAccess.kind, "element");
assert.equal(element.sourceCalleeAccess.selectedElementIndex, 0);
assert.ok(ast.is.IsConstructorDeclaration(checker.getSignatureDeclaration(constructor.selectedSignature)));
assert.equal(checker.typeToString(constructor.sourceResultType), "Box<boolean>");
assert.equal(dynamic.outcome, "untyped");
assert.equal(dynamic.sourceSelectedSignatureKind, "untyped");
assert.equal(dynamic.sourceArguments.length, 2);
assert.equal(dynamic.sourceArgumentBindings.length, 0);
assert.equal(empty.sourceArguments.length, 2);
assert.equal(empty.sourceArgumentBindings.length, 1);
assert.equal(empty.sourceArgumentBindings[0].sourceArgumentIndex, 1);
const objects = inspect("declare function accept(input: object): void; accept({}); accept({});");
assert.deepEqual(objects.program.diagnostics.map(issue => issue.code), []);
const literals = objects.calls.map(call => {
  const argument = objects.checker.getResolvedCallInfo(call).sourceArguments[0];
  assert.ok(argument.type === objects.checker.getTypeAtLocation(argument.expression));
  const repeated = objects.checker.getResolvedCallInfo(call, () => null);
  assert.ok(repeated.kind === "complete" && argument.type === repeated.value.sourceArguments[0].type);
  return argument.type;
});
assert.equal(literals.length, 2);
assert.ok(literals[0] !== literals[1]);

assert.equal(checker.getResolvedCallInfo(undefined), undefined);
for (const refused of [
  inspect('declare function pick(item: number): number; pick("wrong");'),
  inspect("declare function skip(): void; skip();", { noCheck: true }),
]) {
  assert.equal(refused.checker.getResolvedCallInfo(refused.calls[0]), undefined);
}
assert.throws(() => checker.getResolvedCallInfo(inspect("String();").calls[0]), /exact syntax node/);
console.log("TSTS calls: overload, inferred and explicit substitution, rest/spreads, new, untyped and cuts passed");
