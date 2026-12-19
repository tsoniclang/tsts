import assert from "node:assert/strict";
import { checkProject } from "@tsoniclang/tsts";

const options = { strict: true, module: "esnext", target: "es2022", moduleResolution: "bundler", lib: ["es5"] };
const entry = "/project/écoute.ts";
function check(text, additionalFiles = [], changes = {}) {
  const result = checkProject({
    currentDirectory: "/project", useCaseSensitiveFileNames: true, includeBundledLibraries: true,
    files: new Map([[entry, text], ...additionalFiles]), rootFiles: [entry], compilerOptions: options, ...changes,
  });
  assert.equal(result.kind, "program");
  return result.program;
}
const text = `// 🧭
import { choose } from "example";
const result = choose("entrée");
const other = "example";`;
const dependency = "/project/node_modules/example/";
const additional = [
  [dependency + "package.json", JSON.stringify({ name: "example", version: "2.1.0", types: "api.d.ts" })],
  [dependency + "api.d.ts", "export declare function choose<T>(value: T): T;"],
];
const first = check(text, additional);
assert.deepEqual(first.diagnostics.map(issue => issue.code), []);
const file = first.getSourceFile(entry);
assert.ok(file && first.containsSourceFile(file));
const { ast, checker } = first.getSourceFileQueries(file);
assert.equal(ast.getSourceText(file), text);
assert.equal(ast.getFileName(file), entry);
function syntax(root) {
  const nodes = [root];
  for (const node of nodes) ast.forEachChild(node, child => nodes.push(child));
  return nodes;
}
const nodes = syntax(file);
function written(node) {
  const range = ast.authoredRange(node);
  assert.equal(range.kind, "authored");
  return text.slice(range.start, range.end);
}
const call = nodes.find(ast.is.IsCallExpression);
assert.ok(call);
assert.equal(written(call), 'choose("entrée")');
const type = checker.getTypeAtLocation(call);
assert.ok(type);
assert.equal(checker.typeToString(type), '"entrée"');
const literals = nodes.filter(node => ast.is.IsStringLiteral(node) && written(node) === '"example"');
assert.equal(literals.length, 2);
const [specifier, unrelated] = literals;
const id = first.getCheckedModulePackage(specifier);
assert.equal(id?.name, "example");
assert.equal(id?.version, "2.1.0");
const declarationFile = first.resolveModuleSourceFile(specifier);
assert.ok(declarationFile && declarationFile === first.getSourceFile(dependency + "api.d.ts"));
assert.equal(ast.getSourceFile(call) === file, true);
assert.equal(ast.isDeclarationFile(file), false);
assert.equal(ast.isDeclarationFile(declarationFile), true);
assert.equal(ast.ownsNode(file), true);
const chosen = checker.getSymbolAtLocation(ast.callee(call));
const calleeType = checker.getTypeAtLocation(ast.callee(call));
const [signature] = first.getSourceFileQueries(file).typeShape.getCallSignatures(calleeType);
for (const reference of [file, declarationFile, call, chosen, signature, type]) {
  assert.ok(reference);
  assert.equal(Object.isFrozen(reference), true);
  assert.deepEqual(Reflect.ownKeys(reference), []);
  assert.equal(Reflect.set(reference, "IsDeclarationFile", true), false);
}
assert.equal(first.containsSourceFile({ ...file }), false);
assert.throws(() => first.getSourceFileQueries({ ...file }), /exact source file/);
assert.throws(() => ast.isDeclarationFile(call), /exact source file/);
assert.throws(() => checker.typeToString({ ...type }), /exact type/);
assert.equal(first.getCheckedModulePackage(unrelated), undefined);
assert.equal(first.resolveModuleSourceFile(unrelated), undefined);

const second = check(text, additional);
const secondFile = second.getSourceFile(entry);
assert.equal(file === secondFile, false);
assert.equal(second.containsSourceFile(file), false);
assert.equal(second.getSourceFileQueries(secondFile).ast.ownsNode(call), false);
const independent = second.getSourceFileQueries(secondFile).checker;
assert.throws(() => independent.typeToString(type), /exact type/);
assert.throws(() => independent.getSymbolAtLocation(call), /exact syntax node/);
const stop = {};
let steps = 0;
const cut = checker.getResolvedCallInfo(call, () => ++steps === 2 ? stop : null);
assert.ok(cut.kind === "refused" && cut.stop === stop);
assert.equal(steps, 2);

const broken = "// 🧭\nconst café = missing;";
const issue = check(broken).diagnostics.find(item => item.code === 2304);
assert.ok(issue && issue.file);
assert.equal(broken.slice(issue.loc.pos, issue.loc.end), "missing");
assert.match(issue.message, /missing/);
assert.ok(check("let bad = ;").diagnostics.some(item => item.code === 1109));
assert.ok(check("const invalid: string = 12;").diagnostics.some(item => item.code === 2322));
const empty = check("export const n = 2;", [], { selectedLibraries: new Map() });
assert.ok(empty.diagnostics.some(issue => issue.code === 2726 && issue.message.includes("lib.es5.d.ts")));
assert.equal(empty.sourceFiles.length, 1);
console.log("checked_source=pass (resolution, identity, diagnostics, generic calls, UTF-16 ranges, refusal)");
