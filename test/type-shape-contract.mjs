import assert from "node:assert/strict";
import { checkProject } from "@tsoniclang/tsts";

const entry = "/main.ts";
const text = `
  type Items = [key: string, value?: number, ...rest: boolean[]];
  type Box<T> = { readonly id: T; name?: string; readonly [index: number]: T };
  declare const box: Box<42>;
  declare const key: unique symbol;
  declare const source: { [key]: 42 };
  declare const target: { readonly [key]: number };
  declare const other: unique symbol;
  declare const unrelated: { [other]: 42 };
  declare const pair: Items;
  declare function fn(this: Box<string>, ...parts: Items): 123456789012345678901234567890n;
  declare function plain(x: string, y?: number, ...z: bigint[]): boolean;
  declare class Answer { constructor(item: Items); }
  declare const choice: "yes" | "no" | undefined;
  declare const no: never;
  declare const list: ReadonlyArray<number>;
  declare const options: Box<number> & { value: "yes" };
`;
function check() {
  const result = checkProject({
    currentDirectory: "/", useCaseSensitiveFileNames: true, includeBundledLibraries: true,
    files: new Map([[entry, text]]), rootFiles: [entry],
    compilerOptions: { strict: true, module: "esnext", target: "es2022", lib: ["es2022"] },
  });
  assert.equal(result.kind, "program");
  const program = result.program;
  assert.deepEqual(program.diagnostics.map(issue => [issue.code, issue.message]), []);
  const { ast, checker, typeShape } = program.getSourceFileQueries(program.getSourceFile(entry));
  const declarations = new Map();
  function visit(node) {
    if (ast.is.IsVariableDeclaration(node) || ast.is.IsFunctionDeclaration(node) || ast.is.IsClassDeclaration(node)) {
      declarations.set(ast.text(ast.name(node)), ast.name(node));
    }
    ast.forEachChild(node, visit);
  }
  visit(program.getSourceFile(entry));
  return { ast, checker, typeShape, type: name => checker.getTypeAtLocation(declarations.get(name)), declarations };
}
const { ast, checker, typeShape: shape, type, declarations } = check();
const tuple = type("pair");
assert.ok(shape.isTuple(tuple) && shape.isArrayLike(tuple) && shape.isTypeReference(tuple));
const elements = shape.getTupleElementInfos(tuple);
assert.deepEqual(elements.map(item => item.elementKind), ["required", "optional", "rest"]);
assert.deepEqual(elements.map(item => checker.typeToString(item.type)), ["string", "number | undefined", "boolean"]);
assert.deepEqual(elements.map(item => ast.text(ast.name(item.declaration))), ["key", "value", "rest"]);
assert.ok(elements.every((item, index) => item.type === shape.getTupleElementTypes(tuple)[index]));
assert.ok(shape.isNumberLike(shape.removeMissingOrUndefined(elements[1].type)));
assert.ok(shape.isArrayLike(type("list")) && !shape.isTuple(type("list")));
assert.equal(shape.getTupleElementInfos(type("list")).length, 0);
assert.equal(shape.getTypeArguments(type("list")).map(checker.typeToString).join(), "number");
assert.ok(shape.getTypeReferenceTarget(type("list")));
const box = type("box");
const fields = shape.getPropertyInfos(box);
assert.deepEqual(fields.map(field => [field.name, field.optional, field.readonly]),
  [["id", false, true], ["name", true, false]]);
assert.ok(fields[0].symbol === checker.getPropertyOfType(box, "id"));
assert.equal(shape.getNumericLiteralTypeValue(fields[0].type), 42);
assert.ok(fields[0].type === checker.getTypeOfPropertyOfType(box, "id"));
assert.ok(shape.isTypeIdenticalTo(fields[0].type, checker.getTypeAliasArguments(box)[0]));
assert.ok(shape.isNumberLike(shape.getWidenedType(fields[0].type)));
assert.ok(shape.getPropertyInfos(shape.getApparentType(fields[0].type)).some(field => field.name === "toFixed"));
assert.equal(checker.getSymbolName(checker.getTypeAliasSymbol(box)), "Box");
const source = type("source");
const member = shape.getPropertyInfos(source)[0];
const targetKey = shape.getPropertyInfos(type("target"))[0].symbol;
assert.ok(member.symbol !== targetKey);
assert.ok(checker.getPropertyOfType(source, targetKey) === member.symbol);
assert.ok(checker.getTypeOfPropertyOfType(source, targetKey) === member.type);
assert.equal(checker.getPropertyOfType(type("unrelated"), targetKey), undefined);
const indexes = shape.getIndexInfos(box);
assert.equal(indexes.length, 1);
assert.ok(indexes[0].readonly && shape.isNumberLike(indexes[0].keyType) && indexes[0].valueType === fields[0].type);
const fn = shape.getCallSignatures(type("fn"))[0];
const parameters = shape.getSignatureParameterInfos(fn);
assert.deepEqual(parameters.map(item => item.parameterKind), ["required", "optional", "rest"]);
assert.ok(parameters.every(item => item.sourceSymbol === checker.getSignatureParameters(fn)[0]));
assert.ok(shape.getSignatureThisParameterInfo(fn).symbol === checker.getSignatureThisParameter(fn));
assert.equal(shape.getNumericLiteralTypeValue(checker.getReturnTypeOfSignature(fn)), 123456789012345678901234567890n);
const plain = shape.getCallSignatures(type("plain"))[0];
assert.deepEqual(shape.getSignatureParameterInfos(plain).map(item => [item.parameterKind, checker.typeToString(item.type)]),
  [["required", "string"], ["optional", "number | undefined"], ["rest", "bigint[]"]]);
assert.equal(shape.getSignatureThisParameterInfo(plain), undefined);
const constructor = shape.getConstructSignatures(checker.getTypeOfSymbol(checker.getSymbolAtLocation(declarations.get("Answer"))))[0];
assert.ok(shape.getSignatureParameterInfos(constructor)[0].type === tuple);
assert.ok(shape.isNever(type("no")));
assert.ok(shape.isIntersection(type("options")) && shape.getUnionOrIntersectionTypes(type("options")).length === 2);
const choice = type("choice");
assert.ok(shape.isUnion(choice));
assert.equal(shape.getUnionOrIntersectionTypes(choice).filter(shape.isStringLike).length, 2);
assert.equal(shape.getUnionOrIntersectionTypes(choice).filter(shape.isNullish).length, 1);
const foreign = check();
assert.throws(() => foreign.checker.getPropertyOfType(foreign.type("source"), targetKey), /exact symbol/);
assert.throws(() => foreign.typeShape.getPropertyInfos(box), /exact type/);
assert.throws(() => foreign.typeShape.getSignatureParameterInfos(fn), /exact signature/);
console.log("TSTS type shapes: instantiated properties, index, tuple, receivers, rest and scope passed");
