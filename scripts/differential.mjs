import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { performance } from "node:perf_hooks";

import { compareCodeUnits } from "./canonical-order.mjs";
import { removeSuccessfulScratchTree } from "./scratch-lifecycle.mjs";

const [repositoryRoot, nativeArgument] = process.argv.slice(2);
if (repositoryRoot === undefined || nativeArgument === undefined) {
  throw new Error("repository root and exact native compiler are required");
}

const nativeCompiler = nativeArgument;
const generatedCompiler = join(
  repositoryRoot,
  ".temp",
  "target",
  "out",
  "tsts.mjs",
);

function execute(command, arguments_) {
  const started = performance.now();
  const result = spawnSync(command, arguments_, {
    cwd: repositoryRoot,
    encoding: "utf8",
    env: { ...process.env, NO_COLOR: "1" },
    maxBuffer: 64 * 1024 * 1024,
    timeout: 5 * 60 * 1000,
  });
  if (result.error !== undefined) {
    throw result.error;
  }
  return {
    status: result.status,
    signal: result.signal,
    stdout: result.stdout,
    stderr: result.stderr,
    elapsedMilliseconds: Math.round(performance.now() - started),
  };
}

function relativeFiles(root, directory = "") {
  const result = [];
  for (const entry of readdirSync(join(root, directory), {
    withFileTypes: true,
  })) {
    const relative = join(directory, entry.name);
    if (entry.isDirectory()) {
      result.push(...relativeFiles(root, relative));
    } else {
      result.push(relative);
    }
  }
  return result.sort(compareCodeUnits);
}

function compareInvocations(label, native, generated) {
  assert.equal(native.signal, null, `${label}: native compiler was terminated`);
  assert.equal(generated.signal, null, `${label}: generated compiler was terminated`);
  assert.equal(generated.status, native.status, `${label}: exit status differs`);
  assert.equal(generated.stdout, native.stdout, `${label}: stdout differs`);
  assert.equal(generated.stderr, native.stderr, `${label}: stderr differs`);
}

function snapshot(output, expectedFiles) {
  const files = relativeFiles(output);
  assert.deepEqual(files, expectedFiles, "emit: unexpected fixture outputs");
  return files.map(path => readFileSync(join(output, path)));
}

async function verifyEmit(inputs, expectedFiles, incremental = false) {
  const scratchRoot = join(repositoryRoot, ".temp", "differential");
  mkdirSync(scratchRoot, { recursive: true });
  const runRoot = mkdtempSync(join(scratchRoot, "emit-"));
  const output = join(runRoot, "out");
  const common = ["--pretty", "false", ...inputs, "--outDir", output];
  if (incremental) {
    common.push("--incremental", "--tsBuildInfoFile", join(output, "tsconfig.tsbuildinfo"), "--listEmittedFiles");
  }
  const runNative = () => execute(nativeCompiler, [...common, "--singleThreaded"]);
  const runGenerated = () => execute(process.execPath, [generatedCompiler, ...common]);
  mkdirSync(output);
  const native = runNative();
  assert.equal(native.status, 0, native.stdout + native.stderr);
  const expected = snapshot(output, expectedFiles);
  function verifyFiles(label) {
    const actual = snapshot(output, expectedFiles);
    for (const [index, path] of expectedFiles.entries()) {
      assert.equal(actual[index].equals(expected[index]), true, `${label}: ${path} differs`);
    }
  }
  function verifyWarm(label, run) {
    const result = run();
    assert.equal(result.signal, null, `${label}: terminated`);
    assert.equal(result.status, 0, `${label}: compilation failed`);
    assert.equal(result.stdout, "", `${label}: unchanged project emitted files`);
    assert.equal(result.stderr, "", `${label}: unexpected errors`);
    verifyFiles(label);
  }
  if (incremental) {
    assert.notEqual(native.stdout, "", "incremental: native cold run did not emit");
    verifyWarm("native reuse", runNative);
    verifyWarm("generated reading native state", runGenerated);
  }
  renameSync(output, join(runRoot, "native"));
  mkdirSync(output);
  const generated = runGenerated();
  compareInvocations("emit", native, generated);
  verifyFiles("emit");
  if (incremental) {
    verifyWarm("generated reuse", runGenerated);
    verifyWarm("native reading generated state", runNative);
  }
  console.log(
    `${incremental ? "incremental + cross-reuse" : "emit"}: ${expectedFiles.length} byte-identical file(s) native=${native.elapsedMilliseconds}ms generated=${generated.elapsedMilliseconds}ms`,
  );
  await removeSuccessfulScratchTree(repositoryRoot, runRoot);
}

async function verifySourceEncodings() {
  const scratch = mkdtempSync(join(repositoryRoot, ".temp", "encodings-"));
  const source = '\ufeffexport const text = "é😀"; const wrong: number = text;\n';
  const inputs = [
    Buffer.from(source),
    Buffer.from(source, "utf16le"),
    Buffer.from(source, "utf16le").swap16(),
  ].map((bytes, index) => {
    const path = join(scratch, `input${index}.ts`);
    writeFileSync(path, bytes);
    return path;
  });
  const args = ["--noEmit", "--pretty", "false", ...inputs];
  const native = execute(nativeCompiler, [...args, "--singleThreaded"]);
  const generated = execute(process.execPath, [generatedCompiler, ...args]);
  compareInvocations("encoded sources", native, generated);
  assert.equal(native.stdout.match(/TS2322:/gu)?.length, inputs.length);
  await removeSuccessfulScratchTree(repositoryRoot, scratch);
  console.log("encoded sources: UTF-8, UTF-16LE and UTF-16BE diagnostic positions match");
}

async function verifySolutionBuild() {
  const scratch = mkdtempSync(join(repositoryRoot, ".temp", "solution-"));
  const projectRoot = join(scratch, "project");
  const output = join(projectRoot, "out");
  const sources = join(repositoryRoot, "test", "fixtures");
  const units = ["labels", "main", "peer"];
  const files = units.flatMap(unit => [
    `${unit}.d.ts`, `${unit}.js`, `${unit}.tsbuildinfo`,
  ]);
  function configure(unit, dependencies) {
    writeFileSync(join(projectRoot, `${unit}.json`), JSON.stringify({
      compilerOptions: {
        strict: true, composite: true, target: "ES2022", module: "ESNext",
        moduleResolution: "Bundler", types: [], noEmitOnError: true, outDir: "./out",
      },
      files: [`${unit}.ts`],
      references: dependencies.map(name => ({ path: `./${name}.json` })),
    }));
  }
  function run(launch) {
    mkdirSync(projectRoot);
    for (const unit of units) {
      const source = unit === "peer"
        ? join(sources, "valid", "main.ts")
        : join(sources, "project", "src", `${unit}.ts`);
      copyFileSync(source, join(projectRoot, `${unit}.ts`));
      configure(unit, unit === "main" ? ["labels"] : []);
    }
    const args = ["--build", join(projectRoot, "main.json"), join(projectRoot, "peer.json"), "--pretty", "false"];
    function build(label, clean = false) {
      const result = launch([...args, clean ? "--clean" : "--listEmittedFiles"]);
      return { label, result, bytes: snapshot(output, clean ? [] : files) };
    }
    const initial = build("initial");
    const unchanged = build("unchanged");
    writeFileSync(join(projectRoot, "labels.ts"), 'export type State = "done";\nexport function label(state: State): string { return state; }\n');
    const changed = build("changed");
    copyFileSync(join(sources, "semantic", "main.ts"), join(projectRoot, "peer.ts"));
    const invalid = build("invalid");
    const cleaned = build("clean", true);
    configure("labels", ["main"]);
    const cycle = launch(args);
    return { steps: [initial, unchanged, changed, invalid, cleaned], cycle };
  }
  const native = run(args => execute(nativeCompiler, [...args, "--singleThreaded"]));
  renameSync(projectRoot, join(scratch, "native"));
  const generated = run(args => execute(process.execPath, [generatedCompiler, ...args]));
  for (const [index, { label, result, bytes }] of native.steps.entries()) {
    const actual = generated.steps[index];
    compareInvocations(`build ${label}`, result, actual.result);
    assert.equal(result.status === 0, label !== "invalid", `build ${label}: ${result.stdout}`);
    for (const [position, expected] of bytes.entries()) {
      assert.ok(actual.bytes[position].equals(expected), `build ${label}: ${files[position]} differs`);
    }
  }
  assert.equal(native.steps[1].result.stdout, "", "unchanged build must not emit");
  assert.ok(!native.steps[0].bytes[0].equals(native.steps[2].bytes[0]), "edit must change the library declaration");
  assert.match(native.steps[3].result.stdout, /TS2322:/u);
  compareInvocations("build cycle", native.cycle, generated.cycle);
  assert.match(native.cycle.stdout, /TS6202:/u);
  await removeSuccessfulScratchTree(repositoryRoot, scratch);
  console.log("build: referenced projects, reuse, edit, diagnostic, clean and cycle match");
}

for (const fixture of ["valid", "syntax", "semantic"]) {
  const source = join(repositoryRoot, "test", "fixtures", fixture, "main.ts");
  const compilerArguments = ["--noEmit", "--pretty", "false", source];
  const native = execute(nativeCompiler, [...compilerArguments, "--singleThreaded"]);
  const generated = execute(process.execPath, [generatedCompiler, ...compilerArguments]);

  compareInvocations(fixture, native, generated);
  if (fixture === "valid") {
    assert.equal(native.status, 0, "valid fixture did not compile");
    await verifyEmit([source], ["main.js"]);
  } else {
    assert.notEqual(native.status, 0, `${fixture}: diagnostic fixture unexpectedly compiled`);
    assert.notEqual(native.stdout + native.stderr, "", `${fixture}: no diagnostic was produced`);
  }

  console.log(
    `${fixture}: status=${native.status} native=${native.elapsedMilliseconds}ms generated=${generated.elapsedMilliseconds}ms`,
  );
}

await verifySourceEncodings();
const project = ["--project", join(repositoryRoot, "test", "fixtures", "project")];
const artifacts = ["labels.d.ts", "labels.js", "labels.js.map", "main.d.ts", "main.js", "main.js.map"];
await verifyEmit(project, artifacts);
await verifyEmit(project, [...artifacts, "tsconfig.tsbuildinfo"], true);
await verifySolutionBuild();
