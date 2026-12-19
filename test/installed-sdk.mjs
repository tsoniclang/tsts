import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { sdkMembers } from "../scripts/toolchain-javascript.mjs";
import { removeSuccessfulScratchTree } from "../scripts/scratch-lifecycle.mjs";

const [root, tools, tsgo] = process.argv.slice(2);
const staging = await mkdtemp(join(root, ".temp", "installed-client-"));

function run(program, args, cwd, expected = 0) {
  const result = spawnSync(program, args, { cwd, encoding: "utf8" });
  if (result.error) throw result.error;
  assert.equal(result.status, expected, (result.stdout + result.stderr).slice(0, 1500));
  return result.stdout;
}

for (const [name, source] of [
  ["seed", join(tools, "node_modules/@tsoniclang/tsts")],
  ["new", root],
]) {
  const cwd = join(staging, name);
  const modules = join(cwd, "node_modules");
  const installed = join(modules, "@tsoniclang/tsts");
  await mkdir(installed, { recursive: true });
  await writeFile(join(cwd, "package.json"), JSON.stringify({ private: true, type: "module" }));
  await cp(join(source, "package.json"), join(installed, "package.json"));
  await cp(join(source, "dist"), join(installed, "dist"), { recursive: true });
  await sdkMembers(installed);
  await cp(join(tools, "node_modules/@tsonic"), join(modules, "@tsonic"), { recursive: true });
  await cp(join(root, "test/consumer/maintained.mjs"), join(cwd, "maintained.mjs"));
  run(process.execPath, ["maintained.mjs"], cwd);
}

const cwd = join(staging, "new");
const options = ["--ignoreConfig", "--module", "NodeNext", "--target", "ES2022", "--strict",
  "--noUncheckedIndexedAccess", "--exactOptionalPropertyTypes", "--noEmitOnError", "--pretty", "false"];
await cp(join(root, "test/consumer/language.mts"), join(cwd, "language.mts"));
run(tsgo, [...options, "language.mts"], cwd);
run(process.execPath, ["language.mjs"], cwd);

const forbidden = [
  "file.IsDeclarationFile",
  "const writable: { IsDeclarationFile: boolean } = file",
  "program.checker",
  "program.getSourceFileQueries(file).checker",
  "program.sourceFacts",
  "project.extensions",
  "program.getSourceFileQueries(file).typeShape.getConstantValue",
  "program.read(file, {})",
];
await writeFile(join(cwd, "invalid.mts"), [
  'import type { SourceFile, SourceProject, TsonicProgram } from "@tsoniclang/tsts";',
  "declare const file: SourceFile, program: TsonicProgram, project: SourceProject;",
  ...forbidden.map(code => code + ";"),
].join("\n"));
const errors = run(tsgo, [...options, "invalid.mts"], cwd, 1);
const rows = [...errors.matchAll(/invalid\.mts\((\d+),\d+\): error TS\d+/gu)].map(match => Number(match[1]));
assert.deepEqual(rows, forbidden.map((_, index) => index + 3), errors.slice(0, 1500));
await removeSuccessfulScratchTree(root, staging);
console.log("installed_sdk=seed+rebuilt maintained_clients=pass independent_client=pass");
