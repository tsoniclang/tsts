import assert from "node:assert/strict";
import { checkProject } from "@tsoniclang/tsts";

const entry = "/src/index.ts";
const text = `
  import { pair } from "./pair";
  declare const readonly: readonly number[];
  declare const mutable: number[];
  declare let index: number;
  declare const optional: typeof pair | undefined;
  const result = pair.value;
  pair.value = "yes";
  pair["value"] += 1;
  optional?.value;
  pair.read();
  readonly[index];
  mutable[1] = 2;
  delete pair.note;
`;
const other = `
  export declare const pair: {
    get value(): number;
    set value(newValue: number | string);
    read(): string;
    note?: string;
  };
`;
const result = checkProject({
  currentDirectory: "/src", useCaseSensitiveFileNames: true, includeBundledLibraries: true, rootFiles: [entry],
  compilerOptions: { strict: true, module: "esnext", moduleResolution: "bundler", lib: ["es5"] },
  files: new Map([[entry, text], ["/src/pair.d.ts", other]]),
});
assert.equal(result.kind, "program");
const { program } = result;
assert.deepEqual(program.diagnostics.map(issue => issue.message), []);
const file = program.getSourceFile(entry);
const { checker, ast } = program.getSourceFileQueries(file);
assert.equal(ast.isDeclarationFile(file), false);
const module = ast.imports(file)[0];
const declaration = program.resolveModuleSourceFile(module);
assert.equal(ast.isDeclarationFile(declaration), true);
const selected = checker.getResolvedExternalModuleSymbol(checker.getModuleSymbolFromSpecifier(module));
assert.ok(selected && selected === checker.getSymbolAtLocation(declaration));
const [symbol] = checker.getExportsOfModule(selected);
assert.equal(checker.getSymbolName(symbol), "pair");
const accesses = [];
function visit(node) {
  if (ast.is.IsPropertyAccessExpression(node) || ast.is.IsElementAccessExpression(node)) accesses.push(node);
  ast.forEachChild(node, visit);
}
visit(file);
assert.equal(accesses.length, 8);
const info = accesses.map(node => {
  const element = ast.is.IsElementAccessExpression(node);
  const right = element ? checker.getResolvedElementAccessInfo : checker.getResolvedPropertyAccessInfo;
  const wrong = element ? checker.getResolvedPropertyAccessInfo : checker.getResolvedElementAccessInfo;
  assert.equal(wrong(node), undefined);
  const selection = right(node);
  assert.ok(selection?.expression === node);
  assert.ok(Object.isFrozen(selection));
  let steps = 0;
  assert.equal(right(node, () => { steps++; return null; }).kind, "complete");
  for (let limit = 0; limit < steps; limit++) {
    const stop = {};
    let visits = 0;
    const denied = right(node, () => visits++ >= limit ? stop : null);
    assert.ok(denied.kind === "refused" && denied.stop === stop);
    assert.equal(visits, limit + 1);
  }
  return selection;
});
const [read, write, compound, optional, method, readonly, mutable, deleted] = info;
assert.deepEqual(info.map(item => item.accessMode), ["read", "write", "read-write", "read", "read", "read", "write", "delete"]);
assert.ok(read.receiver.valueSymbol === symbol);
assert.ok(read.receiver.valueDeclaration === checker.getSymbolValueDeclaration(symbol));
assert.ok(read.selectedReadDeclaration === compound.selectedReadDeclaration);
assert.ok(write.selectedWriteDeclaration === compound.selectedWriteDeclaration);
assert.ok(ast.is.IsGetAccessorDeclaration(read.selectedReadDeclaration));
assert.ok(ast.is.IsSetAccessorDeclaration(write.selectedWriteDeclaration));
assert.equal(read.selectedWriteDeclaration, undefined);
assert.equal(write.selectedReadDeclaration, undefined);
assert.equal(checker.typeToString(read.sourceReadType), "number");
assert.equal(checker.typeToString(checker.getTypeOfSymbol(compound.selectedSymbol)), "number");
assert.ok(compound.sourceReadType === checker.getTypeAtLocation(compound.expression));
assert.equal(checker.typeToString(compound.sourceReadType), "string");
assert.equal(checker.typeToString(compound.sourceWriteType), "string | number");
assert.ok(optional.optionalChain && !optional.writable && !optional.callCallee);
assert.equal(checker.typeToString(optional.sourceReadType), "number | undefined");
assert.ok(method.callCallee);
assert.ok(!readonly.writable && !checker.getResolvedStorageInfo(readonly.expression).writable);
assert.ok(mutable.writable && checker.getResolvedStorageInfo(mutable.expression).writable);
assert.equal(mutable.selectedElementIndex, 1);
assert.equal(checker.typeToString(deleted.sourceReadType), "string | undefined");

const reexport = checkProject({
  currentDirectory: "/src", useCaseSensitiveFileNames: true, includeBundledLibraries: true, rootFiles: [entry],
  compilerOptions: { strict: true, module: "esnext", moduleResolution: "bundler", lib: ["es5"] },
  files: new Map([
    [entry, 'import * as table from "./barrel.js"; table.Lookup<number>(1); table["Lookup"]<number>(2);'],
    ["/src/barrel.d.ts", 'export { index as Lookup } from "./kernel.js";'],
    ["/src/kernel.d.ts", 'export declare function index<T>(arg: T): T;'],
  ]),
});
assert.equal(reexport.kind, "program");
assert.deepEqual(reexport.program.diagnostics.map(issue => issue.code), []);
const caller = reexport.program.getSourceFile(entry);
const barrel = reexport.program.getSourceFile("/src/barrel.d.ts");
const kernel = reexport.program.getSourceFile("/src/kernel.d.ts");
const { checker: queries, ast: tree } = reexport.program.getSourceFileQueries(caller);
const [endpoint] = tree.statements(kernel);
assert.ok(tree.is.IsFunctionDeclaration(endpoint));
const invocations = tree.statements(caller).filter(tree.is.IsExpressionStatement);
assert.equal(invocations.length, 2);
for (const statement of invocations) {
  const invocation = tree.as.AsExpressionStatement(statement).Expression;
  const target = tree.callee(invocation);
  const member = tree.is.IsPropertyAccessExpression(target)
    ? queries.getResolvedPropertyAccessInfo(target) : queries.getResolvedElementAccessInfo(target);
  const call = queries.getResolvedCallInfo(invocation);
  assert.ok(tree.getSourceFile(member.sourceDeclaration) === barrel);
  assert.ok(tree.is.IsExportSpecifier(member.sourceDeclaration));
  assert.equal(queries.getSymbolName(member.sourceSymbol), "Lookup");
  assert.ok(queries.getSignatureDeclaration(call.selectedSignature) === endpoint);
  assert.ok(member.selectedDeclaration === endpoint);
  assert.ok(member.selectedReadDeclaration === endpoint);
  assert.ok(member.selectedSymbol === queries.getAliasedSymbol(member.sourceSymbol));
  assert.ok(call.sourceCallee.selectedSymbol === member.selectedSymbol);
  assert.ok(call.sourceCalleeAccess.selectedDeclaration === endpoint);
  assert.ok(call.sourceCalleeAccess.declaration === member.sourceDeclaration);
}

console.log("TSTS members: getter, setter, module owner, compound, optional, delete, index and cuts passed");
