import assert from "node:assert/strict";
import { checkProject } from "@tsoniclang/tsts";

function inspect(text, lib = ["esnext"]) {
  const file = "/flow.ts";
  const result = checkProject({
    rootFiles: [file], currentDirectory: "/", useCaseSensitiveFileNames: true,
    files: new Map([[file, text]]), includeBundledLibraries: true,
    compilerOptions: { strict: true, module: "esnext", target: "esnext", lib },
  });
  assert.equal(result.kind, "program");
  const program = result.program;
  const { ast, checker, typeShape } = program.getSourceFileQueries(program.getSourceFile(file));
  const nodes = [program.getSourceFile(file)];
  for (const node of nodes) ast.forEachChild(node, child => nodes.push(child));
  function written(node) {
    const range = ast.authoredRange(node);
    assert.equal(range.kind, "authored");
    return text.slice(range.start, range.end);
  }
  function find(kind, prefix) {
    const node = nodes.find(item => ast.kindName(item) === "Kind" + kind && written(item).startsWith(prefix));
    assert.ok(node, kind + " " + prefix);
    return node;
  }
  return { checker, typeShape, find, written, ast, codes: program.diagnostics.map(item => item.code) };
}

const source = `
interface Spec { name: string; answer: number; compute(): string }
const answer = 2;
const settings: Spec = { name: "a", answer, compute() { return this.name; } };
function complete(flag: boolean) { if (flag) throw Error(); return 0; }
function partial(flag: boolean) { if (flag) return false; }
function generic<T>(input: T) { return input; }
const expression = () => true;
function* values(): Generator<number, string, boolean> {
  const accepted = yield 1;
  if (accepted) yield* [2, 3];
  return "end";
}
async function* asyncValues(): AsyncGenerator<number, void, void> { yield 4; }
declare const mixed: Iterable<number> | Array<string>;
for (const value of mixed) void value;
for (const key in settings) void key;
for (const fresh of [1]) void fresh;
declare const directItems: Generator<number, void, undefined>;
for (const direct of directItems) void direct;
declare const genericList: Iterable<number>;
for (const known of genericList) void known;
const token = Symbol.dispose;
const fake = { dispose: Symbol("different") };
interface Local { [Symbol.dispose](): void; }
interface Remote { [Symbol.asyncDispose](): Promise<void>; }
declare const localResource: Local;
declare const maybe: Local | Remote | null;
declare const many: Local[];
using own = localResource;
for (using item of many) void item;
async function task() {
  await using shared = maybe;
  for await (const item of asyncValues()) void item;
  for await (const sync of [Promise.resolve(1)]) void sync;
}
enum Code { First = 7, Next, Label = "hello" }
class Base {}
interface Tag {}
class Derived extends Base implements Tag {}
switch (answer) { case 2: break; default: break; }
export {};
`;
const { checker, typeShape, find, written, ast, codes } = inspect(source);
assert.deepEqual(codes, []);
const typeName = checker.typeToString;
const completed = checker.getResolvedCallableCompletionInfo(find("FunctionDeclaration", "function complete"));
assert.equal(completed.canFallThrough, false);
assert.equal(checker.getResolvedCallableCompletionInfo(find("FunctionDeclaration", "function partial")).canFallThrough, true);
assert.equal(checker.getResolvedCallableCompletionInfo(find("ArrowFunction", "() =>")).canFallThrough, false);
assert.equal(checker.getResolvedCallableCompletionInfo(find("Identifier", "answer")), undefined);
const declaration = find("FunctionDeclaration", "function* values");
const generator = checker.getResolvedGeneratorInfo(declaration);
assert.equal(generator.generatorKind, "sync");
assert.ok(generator.declaration === declaration);
assert.deepEqual(Object.values(generator.iterationTypes).map(typeName), ["number", "string", "boolean"]);
const yielded = checker.getResolvedYieldInfo(find("YieldExpression", "yield 1"));
assert.equal(yielded.yieldKind, "value");
assert.equal(typeName(yielded.sourceResumeType), "boolean");
assert.ok(yielded.generator === generator);
const delegated = checker.getResolvedYieldInfo(find("YieldExpression", "yield*"));
assert.equal(delegated.delegation.kind, "synchronous-iterator-protocol");
assert.equal(typeName(delegated.delegation.iterationTypes.yieldType), "number");
assert.equal(checker.getResolvedYieldInfo(find("YieldExpression", "yield 4")).generator.generatorKind, "async");
const getLoop = prefix => checker.getResolvedIterationInfo(find("ForOfStatement", prefix));
const loop = getLoop("for (const value");
assert.equal(loop.iterationKind, "for-of");
assert.equal(loop.mechanism.kind, "union");
assert.deepEqual(loop.mechanism.alternatives.map(item => item.protocol.resolutionKind).sort(),
  ["known-iterable-instantiation", "selected-iterator-member"]);
assert.equal(getLoop("for (const known").mechanism.protocol.resolutionKind, "known-iterable-instantiation");
assert.equal(getLoop("for (const fresh").mechanism.protocol.resolutionKind, "selected-iterator-member");
assert.equal(getLoop("for (const direct").mechanism.protocol.iterableTargetType !== undefined, true);
assert.equal(getLoop("for await (const item").mechanism.kind, "asynchronous-iterator-protocol");
const adapted = getLoop("for await (const sync");
assert.equal(adapted.mechanism.kind, "synchronous-iterator-adapted-to-async");
assert.equal(typeName(adapted.sourceElementType), "number");
const keys = checker.getResolvedIterationInfo(find("ForInStatement", "for"));
assert.equal(keys.mechanism.kind, "property-key-enumeration");
assert.equal(typeName(keys.sourceElementType), "string");
const resource = prefix => checker.getResolvedResourceManagementInfo(find("VariableDeclaration", prefix));
const disposable = resource("own =");
assert.equal(disposable.acquisition.kind, "initializer");
assert.equal(disposable.disposal.alternatives[0].kind, "sync");
assert.equal(resource("item").acquisition.kind, "iteration");
assert.deepEqual(resource("shared").disposal.alternatives.map(item => item.kind).sort(), ["async", "sync"]);
assert.equal(resource("answer"), undefined);
const symbol = checker.getResolvedWellKnownSymbolInfo(find("ComputedPropertyName", "[Symbol.dispose]"));
assert.equal(symbol.kind, "dispose");
assert.ok(symbol.wellKnownSymbol === checker.getResolvedWellKnownSymbolInfo(find("PropertyAccessExpression", "Symbol.dispose")).wellKnownSymbol);
assert.equal(checker.getResolvedWellKnownSymbolInfo(find("PropertyAssignment", "dispose:")), undefined);
for (const [kind, prefix, role] of [["PropertyAssignment", "name:", "property"],
  ["ShorthandPropertyAssignment", "answer", "shorthand"], ["MethodDeclaration", "compute()", "method"]]) {
  const element = find(kind, prefix);
  const choice = checker.getResolvedObjectLiteralElementInfo(element);
  assert.equal(choice.elementKind, role);
  assert.equal(typeName(choice.contextualType), "Spec");
  assert.ok(choice.element === element && choice.objectLiteral === ast.parent(element));
  assert.ok(choice.sourceSelectedDeclarations[0] === choice.sourceSelectedDeclaration);
  assert.ok(written(choice.sourceSelectedDeclaration).startsWith(prefix));
}
const signature = checker.getSignatureFromDeclaration(find("FunctionDeclaration", "function generic"));
assert.equal(typeShape.couldContainTypeVariables(typeShape.getReturnTypeOfSignature(signature)), true);
for (const [prefix, value] of [["First", 7], ["Next", 8], ["Label", "hello"]]) {
  const member = find("EnumMember", prefix);
  assert.equal(checker.getConstantValue(member), value);
  assert.equal(typeShape.getConstantValue(member), value);
}
const derived = find("ClassDeclaration", "class Derived");
assert.deepEqual(ast.extendsHeritageElements(derived).map(written), ["Base"]);
assert.deepEqual(ast.implementsHeritageElements(derived).map(written), ["Tag"]);
assert.equal(written(ast.as.AsCaseOrDefaultClause(find("CaseClause", "case")).Expression), "2");
assert.equal(ast.as.AsCaseOrDefaultClause(find("DefaultClause", "default")).Expression, undefined);
assert.equal(ast.as.AsCaseOrDefaultClause(derived), undefined);
const other = inspect('for (const letter of "text") void letter; for (const item of [1]) void item;', ["es5"]);
assert.deepEqual(other.codes, []);
assert.equal(other.checker.getResolvedIterationInfo(other.find("ForOfStatement", "for (const letter")).mechanism.kind, "string-code-unit-index");
assert.equal(other.checker.getResolvedIterationInfo(other.find("ForOfStatement", "for (const item")).mechanism.kind, "array-like-index");
assert.throws(() => other.checker.getResolvedGeneratorInfo(declaration), /exact syntax node/);
const broken = inspect("function f(){ return missing; }", ["es5"]);
assert.deepEqual(broken.codes, [2304]);
assert.equal(broken.checker.getResolvedCallableCompletionInfo(broken.find("FunctionDeclaration", "function f")), undefined);
console.log("source_flow=pass (checked object, completion, generators, iteration, symbols and disposal)");
