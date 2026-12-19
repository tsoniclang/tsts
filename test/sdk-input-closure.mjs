import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFile, cp, mkdir, mkdtemp, readFile, rename, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { removeSuccessfulScratchTree } from "../scripts/scratch-lifecycle.mjs";
import { sdkMembers } from "../scripts/toolchain-javascript.mjs";

const [root, target, tsgo] = process.argv.slice(2);
const cwd = await mkdtemp(join(root, ".temp", "sdk-source-"));
for (const directory of ["modules", "packages", "support", "runtime", "node_modules", "implementations"]) {
  await symlink(join(target, directory), join(cwd, directory), "dir");
}
await copyFile(join(target, "package.json"), join(cwd, "package.json"));
await cp(join(target, "sdk"), join(cwd, "sdk"), { recursive: true });
await cp(join(target, "language"), join(cwd, "language"), { recursive: true });

function compile(args, accept) {
  const compilation = spawnSync(tsgo, [
    "--ignoreConfig", "--module", "NodeNext", "--target", "ES2022", "--strict",
    "--exactOptionalPropertyTypes", "--noUncheckedIndexedAccess", "--pretty", "false", ...args,
  ], { cwd, encoding: "utf8" });
  if (compilation.error) throw compilation.error;
  assert.equal(compilation.signal, null);
  assert.equal(compilation.status === 0, accept, (compilation.stdout + compilation.stderr).slice(0, 1000));
  return compilation.stdout;
}

const operations = join(cwd, "language/operations.ts");
const excluded = join(cwd, "operations.ts");
await rename(operations, excluded);
const absent = compile(["--noEmit", "sdk/index.ts"], false);
assert.match(absent, /sdk\/tsonic\.ts[^\n]+TS2307[^\n]+language\/operations\.js/u);
const source = await readFile(excluded, "utf8");
const first = source.indexOf("    Intrinsic(");
const next = source.indexOf("    Literal(", first);
assert.ok(first > 0 && next > first);
await writeFile(operations, source.slice(0, first) + source.slice(next));
const incomplete = compile(["--noEmit", "sdk/index.ts"], false);
assert.match(incomplete, /Property 'Intrinsic' is missing/u);
await rename(excluded, operations);

const distribution = join(cwd, "client");
await mkdir(distribution);
await copyFile(join(root, "package.json"), join(distribution, "package.json"));
await copyFile(join(root, "dist/index.js"), join(cwd, "index.js"));
await writeFile(join(cwd, "language/leak.ts"), "export type Outside = true;\n");
const api = join(cwd, "sdk/api.ts");
await writeFile(api, await readFile(api, "utf8") + '\nexport type { Outside } from "../language/leak.js";\n');
compile(["--declaration", "--emitDeclarationOnly", "--noEmitOnError", "--outDir", "client/dist", "sdk/api.ts"], true);
await rename(join(cwd, "index.js"), join(distribution, "dist/index.js"));
await assert.rejects(sdkMembers(distribution), /Unexpected bootstrap SDK member: dist\/(language|sdk)/u);
await removeSuccessfulScratchTree(root, cwd);
console.log("sdk_closure=pass (missing module, missing binding, invalid installed declaration root)");
