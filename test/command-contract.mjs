import assert from "node:assert/strict";
import {
  getBundledLibraryClosure, formatDiagnostics, checkProject, transpileModule, transpileDeclaration,
} from "@tsoniclang/tsts";

const root = "/project/main.ts";
const libs = getBundledLibraryClosure(["lib.es2024.d.ts","lib.es5.d.ts"]);
assert.equal(libs.length, new Set(libs.map(file => file.name)).size);
assert.ok(libs.some(file => file.name === "lib.es5.d.ts" && file.text.includes("interface Array<T>")));
assert.equal(libs.at(-1).name, "lib.es2024.d.ts");
assert.ok(libs.every(file => file.path === "bundled:///libs/" + file.name));
assert.throws(() => getBundledLibraryClosure(["lib.notreal.d.ts"]), /Unknown bundled library/);
assert.throws(() => getBundledLibraryClosure(["../lib.es5.d.ts"]), /Unknown bundled library/);
const emit = { fileName: root, compilerOptions: { module: "esnext", target: "es2022" }, reportDiagnostics: true };
const sample = 'export const unit: number = 42;';
const js = transpileModule(sample, { ...emit, compilerOptions: { ...emit.compilerOptions, sourceMap: true } });
assert.deepEqual(js.diagnostics.map(issue => issue.message), []);
assert.match(js.outputText, /export const unit = 42;/);
assert.equal(JSON.parse(js.sourceMapText).sources[0], "main.ts");
const dts = transpileDeclaration(sample, emit);
assert.deepEqual(dts.diagnostics.map(issue => issue.message), []);
assert.match(dts.outputText, /export declare const unit: number;/);
assert.deepEqual(transpileModule('const broken = ;', emit).diagnostics.map(issue => issue.code), [1109]);
const unsupported = transpileModule(sample, { compilerOptions: { whatever: true } });
assert.equal(unsupported.outputText, "");
assert.deepEqual(unsupported.diagnostics.map(issue => issue.code), [5023]);
const files = new Map([[root, 'export const value = new Map<string, bigint>();']]);
const commandLine = [
  "--strict", "--noLib", "--noEmit", "--singleThreaded", "--target", "es2024",
  "--module", "nodenext", "--moduleResolution", "nodenext", ...libs.map(source => source.path), root,
];
const project = { files, includeBundledLibraries: true, useCaseSensitiveFileNames: true, currentDirectory: "/project", commandLine };
const command = checkProject(project);
assert.equal(command.kind, "program");
const first = command.program;
assert.deepEqual(first.diagnostics.map(item => item.message), []);
assert.deepEqual(first.extensionDiagnostics, []);
const entry = first.getSourceFile(root);
const second = checkProject(project).program;
files.clear();
assert.ok(entry && entry !== second.getSourceFile(root));
assert.throws(() => second.getSourceFileQueries(entry), /exact source file/);
assert.throws(() => checkProject({ ...project, rootFiles: [] }), /cannot be combined/);
const invalid = checkProject({ ...project, commandLine: ["--notARealFlag", root] });
assert.equal(invalid.kind, "invalid-config");
assert.deepEqual(invalid.diagnostics.map(item => item.code), [5023]);
assert.match(formatDiagnostics(invalid.diagnostics), /error TS5023: .*notARealFlag/);
assert.throws(() => formatDiagnostics([{ ...invalid.diagnostics[0] }]), /exact compiler diagnostic/);

const contents = 'const name = "🌏"; const bad = absent;';
const input = {
  files: new Map([[root, contents]]), currentDirectory: "/project", rootFiles: [root],
  includeBundledLibraries: true, useCaseSensitiveFileNames: true, compilerOptions: { lib: ["es5"], strict: true },
};
const failed = checkProject(input);
assert.equal(failed.kind, "program");
const [diagnostic] = failed.program.diagnostics;
assert.equal(diagnostic.code, 2304);
assert.equal(diagnostic.loc.pos, contents.indexOf("absent"));
assert.ok(diagnostic.file === failed.program.getSourceFile(root));
assert.equal(formatDiagnostics([diagnostic], "/project"),
  "main.ts(1," + (contents.indexOf("absent") + 1) + "): error TS2304: Cannot find name 'absent'.\n");
const fence = checkProject({
  ...input, requiredProviderModules: [{ specifierPrefix: "pkg/", message: "Reserved imports" }],
  files: new Map([[root, 'import { value } from "pkg/private"; export const result = value;'],
    ["/project/node_modules/pkg/private.d.ts", "export declare const value: number;"]]),
});
assert.deepEqual(fence.program.extensionDiagnostics.map(item => [item.numericCode, item.message]), [[9000022, "Reserved imports"]]);
assert.equal(fence.program.getSourceFile("/project/node_modules/pkg/private.d.ts"), undefined);
assert.throws(() => fence.program.sourceFacts, /not published/);
console.log("compiler_command=pass (native arguments, library closure, module authority, isolation and diagnostics)");
