import assert from "node:assert/strict";
import { checkProject } from "@tsoniclang/tsts";

const main = "/src/main.ts";
const first = "/cap/a/es5.d.ts";
const second = "/cap/b/core.d.ts";
const libraries = new Map([["lib.es5.d.ts", first], ["lib.es2015.core.d.ts", second]]);
const directive = '/// <reference lib="es2015.core" />';
const minimal = [
  "interface Array<T> { length: number; }", "interface Boolean {}", "interface Number {}",
  "interface String {}", "interface Function {}", "interface Object {}", "interface RegExp {}",
  "interface IArguments {}", "interface NewableFunction extends Function {}", "interface CallableFunction extends Function {}",
].join("\n");
const input = {
  currentDirectory: "/src", useCaseSensitiveFileNames: true, includeBundledLibraries: true,
  files: new Map([
    [main, directive + "\nexport const n: number = value;"],
    [first, minimal], [second, "declare const value: number;"],
  ]),
  rootFiles: [main], compilerOptions: { strict: true, lib: ["es5"] }, selectedLibraries: libraries,
};
function check(changes) {
  const result = checkProject({ ...input, ...changes });
  assert.equal(result.kind, "program");
  return result.program;
}
function accepted(changes, names) {
  const result = check(changes);
  assert.deepEqual(result.diagnostics.map(item => item.message), []);
  assert.deepEqual(result.sourceFiles.map(result.ast.getFileName), names);
  for (const file of result.sourceFiles) assert.ok(result.getSourceFile(result.ast.getFileName(file)) === file);
}
accepted({}, [first, second, main]);
accepted({
  compilerOptions: { target: "es2022" },
  selectedLibraries: new Map([["lib.es2022.full.d.ts", first], ["lib.es2015.core.d.ts", second]]),
}, [second, first, main]);
const config = "/src/tsconfig.json";
const { rootFiles, compilerOptions, ...environment } = input;
const configured = checkProject({
  ...environment, configFileName: config, includeBundledLibraries: false,
  files: new Map([...input.files, [config, JSON.stringify({ compilerOptions, files: ["main.ts"] })]]),
});
assert.equal(configured.kind, "program");
assert.deepEqual(configured.program.diagnostics.map(item => item.code), []);
assert.deepEqual(configured.program.sourceFiles.map(configured.program.ast.getFileName), [first, second, main]);
const direct = "bundled:///libs/lib.es5.d.ts";
for (const includeBundledLibraries of [false, true]) {
  const loaded = check({
    includeBundledLibraries, selectedLibraries: new Map(),
    compilerOptions: { noLib: true }, rootFiles: [...rootFiles, direct],
  });
  assert.equal(loaded.getSourceFile(direct) !== undefined, includeBundledLibraries);
}
const absent = check({ selectedLibraries: new Map([["lib.es5.d.ts", "/cap/absent.d.ts"]]) });
assert.equal(absent.getSourceFile(direct), undefined);
assert.ok(absent.diagnostics.some(item => item.code === 2726));
accepted({ compilerOptions: { lib: ["es5"], libReplacement: true } }, [first, second, main]);
accepted({ compilerOptions: { noLib: true }, rootFiles: [main, second, first] }, [first, second, main]);
accepted({
  selectedLibraries: new Map([["lib.es2015.core.d.ts", first], ["lib.es5.d.ts", first]]),
  files: new Map([[main, directive + "\nexport const x = 0;"], [first, minimal]]),
}, [first, main]);
accepted({
  useCaseSensitiveFileNames: false,
  selectedLibraries: new Map([["lib.es5.d.ts", "/cap/A/ES5.d.ts"], ["lib.es2015.core.d.ts", "../cap/b/core.d.ts"]]),
}, ["/cap/A/ES5.d.ts", second, main]);
const missing = check({ selectedLibraries: new Map([["lib.es5.d.ts", first]]) });
assert.deepEqual(missing.sourceFiles.map(missing.ast.getFileName), [first, main]);
const issues = missing.diagnostics.filter(item => item.code === 2726 || item.code === 2727);
assert.deepEqual(issues.map(item => item.code), [2726]);
assert.ok(issues[0].file === missing.getSourceFile(main));
assert.equal(input.files.get(main).slice(issues[0].loc.pos, issues[0].loc.end), "es2015.core");
assert.throws(() => check({ selectedLibraries: new Map([["es5", first]]) }), /Invalid library/);
assert.throws(() => check({ selectedLibraries: new Map([["lib.nosuch.d.ts", first]]) }), /Invalid library/);
console.log("selected_libraries=pass (paths, root identity, transitive directives, priority and missing authority)");
