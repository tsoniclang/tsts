import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { buildToolchain } from "../scripts/toolchain.mjs";
import {
  buildOptions, commit, createToolchainFixture, removeToolchainFixtures, runGit,
} from "./support/toolchain-fixture.mjs";

test("only exact, selected compiler changes enter the translation snapshot", async () => {
  const fixture = await createToolchainFixture("compiler-input-");
  const root = fixture.repositoryRoot;
  const path = join(root, "compiler/selection.json");
  const original = JSON.parse(await readFile(path, "utf8"));
  async function refuse(change, error) {
    const input = structuredClone(original);
    change(input);
    await writeFile(path, JSON.stringify(input));
    runGit(root, ["add", "compiler"]);
    commit(root, "change compiler selection");
    await assert.rejects(buildToolchain(root, buildOptions(fixture)), error);
  }
  await refuse(input => { input.revision = "f".repeat(40); }, /compiler revision/);
  await refuse(input => { input.pristineDigest = "0".repeat(64); }, /pristine compiler/);
  await refuse(input => { input.edits[0].changes[0].line--; }, /preimage/);
  await refuse(input => { input.edits[0].changes[0].before = []; }, /preimage/);
  await refuse(input => { input.edits[0].changes[0].before[0] = "func main() { panic(1) }"; }, /preimage/);
  await refuse(input => { input.edits[0].path = "cmd/tsc/unused.go"; }, /not a selected Go/);
  await refuse(input => { input.edits[0].changes.push(input.edits[0].changes[0]); }, /preimage/);
  const extra = "extra.go";
  await writeFile(join(root, "compiler", extra), "package unused\n");
  await refuse(() => {}, /compiler input inventory/);
  await refuse(input => { input.additions = [extra]; }, /effective compiler closure/);
  await removeToolchainFixtures(fixture);
});
