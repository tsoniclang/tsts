import assert from "node:assert/strict";
import { checkProject, checkTsonicProject } from "@tsoniclang/tsts";

const entry = "/app/main.ts";
const environment = { bundle: "tsonic", libraries: ["es2022"], conditions: [] };
const barrel = "/app/counts.ts";
const project = (text, extra = []) => ({
  mode: "roots", currentDirectory: "/app", useCaseSensitiveFileNames: true, rootFiles: [entry], environment,
  files: new Map([[barrel, 'export { int32 as word } from "@tsonic/types";'], [entry, text], ...extra]),
});

function accepted(input) {
  const result = checkTsonicProject(input);
  assert.equal(result.kind, "accepted", JSON.stringify({
    kind: result.kind, errors: result.diagnostics?.map(issue => [issue.code, issue.message]), stop: result.stop?.requirement,
  }));
  return result.program;
}

function refused(text, code) {
  const result = checkTsonicProject(project(text));
  assert.equal(result.kind, "rejected");
  assert.equal("program" in result, false);
  assert.ok(result.diagnostics.some(item => item.code === code), result.diagnostics.map(item => item.code).join(","));
}

function source(reverse) {
  const declarations = [
    'declare function choose(value: number): "binary64";',
    'declare function choose(value: word): "integer";',
  ];
  if (reverse) declarations.reverse();
  return [
    '// 🧭 original spelling',
    'import { word } from "./counts";',
    'type Width = word;',
    'function identity<T>(value: T): T { return value; }',
    'function relay<T>(input: T): T { return identity(input); }',
    ...declarations,
    'const amount = word(4_2);',
    'const same: Width = identity(amount);',
    'export const tag = choose(identity(amount));',
    'export const next = same + 1;',
    'export const previous = 9 - same;',
    'export const low = 0 <= same;',
    'export const whole = relay(word(7));',
    'export const real = relay(7);',
    'function local(word: (value: number) => string) { return word(0); }',
  ].join("\r\n");
}

function ordinary(reverse) {
  const text = source(reverse);
  const result = checkProject({
    currentDirectory: "/app", useCaseSensitiveFileNames: true, includeBundledLibraries: true, rootFiles: [entry],
    compilerOptions: { strict: true, module: "esnext", moduleResolution: "bundler", lib: ["es2022"] },
    files: new Map([[entry, text], [barrel, "export type word = number; export declare function word(n: number): word;"]]),
  });
  assert.equal(result.kind, "program");
  assert.deepEqual(result.program.diagnostics.map(item => item.code), []);
  const file = result.program.getSourceFile(entry);
  const { ast, checker } = result.program.getSourceFileQueries(file);
  const target = find(ast, file, text, "choose(identity(amount))");
  assert.equal(checker.typeToString(checker.getTypeAtLocation(target)), reverse ? '"integer"' : '"binary64"');
}

function find(ast, file, text, code) {
  const pending = [file];
  for (const node of pending) {
    const range = ast.authoredRange(node);
    if (range.kind === "authored" && text.slice(range.start, range.end) === code) return node;
    ast.forEachChild(node, child => pending.push(child));
  }
  assert.fail("Missing syntax for " + code);
}

function verify(reverse) {
  const text = source(reverse);
  const input = project(text);
  const program = accepted(input);
  const file = program.getSourceFile(entry);
  assert.equal(file === program.roots[0], true);
  const view = program.getSourceFileQueries(file);
  const ast = program.ast;
  const locate = code => find(ast, file, text, code);
  const use = code => program.read(locate(code));
  for (const reader of [program, view]) {
    for (const field of ["checker", "extensions", "extensionDiagnostics", "sourceFacts", "getTypeAtLocation"]) {
      assert.equal(field in reader, false);
    }
    assert.equal("getConstantValue" in reader.typeShape, false);
  }
  const declaration = program.resolveModuleSourceFile(ast.imports(file)[0]);
  assert.equal(declaration === program.getSourceFile(barrel), true);
  assert.equal(ast.parent(ast.statements(file)[0]) === file, true);
  assert.equal(ast.isDeclarationFile(file), false);
  assert.equal(program.containsSourceFile({ ...file }), false);
  assert.equal(ast.getSourceText(file), text);
  input.files.set(entry, "invalid");
  input.rootFiles.length = 0;
  assert.equal(ast.getSourceText(file), text);
  assert.equal(program.roots.length, 1);
  assert.equal(use("4_2").operation.spelling, "4_2");
  assert.equal(use("word(4_2)").operation.kind, "conversion");
  assert.equal(use("word(0)").operation.kind, "invocation");
  assert.equal(program.domain(use("word(0)").type), "string");
  assert.equal(program.domain(use("identity(amount)").type), "int32");
  assert.equal(use("same + 1").operation.kind, "binary");
  assert.equal(use("same + 1").operation.domain, "int32");
  assert.equal(program.domain(use("same + 1").type), "int32");
  assert.equal(program.domain(use("1").type), "int32");
  assert.equal(use("9 - same").operation.domain, "int32");
  assert.equal(program.domain(use("9").type), "int32");
  assert.equal(use("0 <= same").operation.domain, "int32");
  assert.equal(program.domain(use("0 <= same").type), "boolean");
  const choice = use("choose(identity(amount))");
  assert.equal(program.typeToString(choice.type), '"integer"');
  assert.equal(choice.operation.call.declaration === locate('declare function choose(value: word): "integer";'), true);

  const inner = locate("identity(input)");
  assert.equal(view.read(inner), undefined);
  assert.equal(program.read(inner), undefined);
  const contexts = program.contexts(inner);
  assert.equal(contexts.length, 3);
  const open = contexts.find(context => context.kind === "definition");
  const complete = [use("relay(word(7))").operation.call.body, use("relay(7)").operation.call.body];
  const expected = new Map([[open, undefined], [complete[0], "int32"], [complete[1], "float64"]]);
  assert.equal(expected.size, 3);
  for (const context of reverse ? [...contexts].reverse() : contexts) {
    assert.ok(expected.has(context));
    const observation = view.read(inner, context);
    assert.equal(observation === program.read(inner, context), true);
    assert.equal(observation.node === inner, true);
    assert.equal(observation.operation.kind, "invocation");
    assert.equal(program.domain(observation.type), expected.get(context));
    assert.equal(program.domain(observation.operation.call.parameters[0]), expected.get(context));
    if (context === open) assert.equal(program.typeToString(observation.type), "T");
    assert.equal(Object.isFrozen(observation.operation.call.parameters), true);
    assert.equal(Object.isFrozen(context.substitutions), true);
    assert.equal(Reflect.set(observation, "type", {}), false);
  }
  assert.throws(() => program.read(inner, { ...open }), /exact application/);
  assert.throws(() => view.read(inner, choice.context), /exact application/);
  assert.throws(() => program.read({ ...inner }, open), /exact syntax node/);
  assert.equal(program.getSourceFileQueries(declaration).read(inner, complete[0]) === view.read(inner, complete[0]), true);
  return { program, inner, open, file, complete };
}

ordinary(false);
const first = verify(true);
ordinary(true);
const second = verify(false);
assert.throws(() => first.program.read(first.inner, second.open), /exact application/);
assert.throws(() => second.program.read(first.inner), /exact syntax node/);
assert.throws(() => first.program.getSourceFileQueries(second.file), /exact source file/);
assert.equal(first.program.domain(first.program.read(first.inner, first.complete[0]).type), "int32");
refused('import type { int32 } from "@tsonic/types"; int32(1);', 1361);
refused('import { int32 } from "@tsonic/types"; function bad(value: number): int32 { return value; }', 2322);
refused('import { int32 } from "@tsonic/types"; const bad: int32 = 2.5;', 2322);
refused('import { int32 } from "@tsonic/types"; type word = number; const bad: word = int32(2);', 2322);
refused('import { int32 } from "@tsonic/types"; const bad: int32 = 100 + 100;', 2322);
refused('type int32 = intrinsic;', 2795);
refused('import type { int32, uint32 } from "@tsonic/types"; declare const value: int32; const bad: uint32 = value;', 2322);
refused('import type { int32 } from "@tsonic/types"; declare const value: int32; const bad: object = value;', 2322);
refused('import type { int32 } from "@tsonic/types"; declare const value: int32; const bad: int32 & number = value;', 2322);
refused('import type { int32 } from "@tsonic/types"; declare const value: int32; const bad = value + 1.5;', 2365);
refused('import type { int32 } from "@tsonic/types"; declare const value: int32; const n: number = 1; const bad = n + value;', 2365);
const categories = [
  'import type { int32, uint32, char } from "@tsonic/types";',
  'type Index<T> = { field: T };',
  'type Nominal = Index<int32>["field"];',
  'type Exact = Nominal extends number ? false : true;',
  'const exact: Exact = true;',
  'function observe(value: Nominal | char | undefined): int32 {',
  '  if (typeof value === "number") return value + 3;',
  '  if (typeof value === "string") { const unit: char = value; }',
  '  return 0;',
  '}',
  'function coherent(input: NonNullable<int32 | undefined>): int32 { return input; }',
  'declare const typed: int32;',
  'const alternatives: int32 | uint32 = typed;',
].join("\n");
const categorized = accepted(project(categories));
const add = find(categorized.ast, categorized.roots[0], categories, "value + 3");
assert.equal(categorized.domain(categorized.read(add).type), "int32");
assert.equal(categorized.read(add).operation.domain, "int32");
const forged = checkTsonicProject({ ...project("export {};"), extensions: [] });
assert.equal(forged.kind, "invalid-request");
console.log("tsonic=pass (typed primitive, actual overload, opaque identity, open and applied uses)");
