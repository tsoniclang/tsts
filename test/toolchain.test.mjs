import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmod,
  link,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  symlink,
  writeFile,
} from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import test from "node:test";

import { compareCodeUnits } from "../scripts/canonical-order.mjs";
import { stageGoModuleCache } from "../scripts/go-module-cache.mjs";
import { removeSuccessfulScratchTree } from "../scripts/scratch-lifecycle.mjs";
import { sealTargetManifest, verifyTargetManifest } from "../scripts/target-manifest.mjs";
import { verifyRepositoryAuthority } from "../scripts/toolchain-authority.mjs";
import {
  exactAuthorityEnvironment,
  exactToolchainEnvironment,
  prepareToolchainState,
} from "../scripts/toolchain-environment.mjs";
import { verifyBootstrapSdk } from "../scripts/toolchain-javascript.mjs";
import { assembleTypeScriptGoSource } from "../scripts/toolchain-snapshots.mjs";
import {
  buildToolchain,
  installToolchainPackage,
  openSelectedToolchain,
  openToolchain,
  toolchainEnvironment,
} from "../scripts/toolchain.mjs";
import {
  advanceSelection,
  buildOptions,
  createToolchainFixture,
  removeToolchainFixtures,
  runGit,
  selectGitlink,
} from "./support/toolchain-fixture.mjs";

const digestA = "a".repeat(64);
const digestB = "b".repeat(64);

test("printer admission compares each source input against the selected Microsoft revision", async () => {
  const fixture = await createToolchainFixture("printer-");
  await verifyBootstrapSdk(fixture.repositoryRoot);
  for (const input of ["tools/scripts/tsc/ast.json", "packages/typescript/src/api/node/protocol.ts", "tsc/internal/ast/nodeflags.go"]) {
    const path = join(fixture.repositoryRoot, "vendor/typescript-go", input);
    const previous = await readFile(path);
    await writeFile(path, "crossed");
    await assert.rejects(verifyBootstrapSdk(fixture.repositoryRoot), /differ from the selected Microsoft source/u);
    await writeFile(path, previous);
  }
  await removeToolchainFixtures(fixture);
});

test("canonical build is deterministic, fresh, closed, and fully owned", async () => {
  const fixture = await createToolchainFixture("deterministic-");
  const staleDist = join(fixture.repositoryRoot, "tools", "tsonic-typescript", "dist");
  await mkdir(staleDist, { recursive: true });
  await writeFile(join(staleDist, "index.js"), "export const identity = 'stale';\n", "utf8");

  const sdk = join(fixture.repositoryRoot, "tools/tsts");
  for (const member of ["package.json", "dist/index.js", "dist/api.d.ts"]) {
    const path = join(sdk, member);
    const original = await readFile(path);
    await writeFile(path, "stale");
    await assert.rejects(verifyBootstrapSdk(fixture.repositoryRoot), /package differs/u);
    await writeFile(path, original);
  }

  const ambient = saveEnvironment([
    "PATH", "GOMODCACHE", "GOPROXY", "GOSUMDB", "GOENV", "GOFLAGS",
    "NODE_OPTIONS", "NODE_PATH", "NPM_CONFIG_PREFIX",
  ]);
  Object.assign(process.env, {
    PATH: fixture.poisonPath,
    GOMODCACHE: "/poison/modules",
    GOPROXY: "https://poison.invalid",
    GOSUMDB: "poison.invalid",
    GOENV: "/poison/goenv",
    GOFLAGS: "-mod=mod",
    NODE_OPTIONS: "--require=/poison.js",
    NODE_PATH: "/poison/node_modules",
    NPM_CONFIG_PREFIX: "/poison/npm",
  });
  let first;
  try {
    first = await buildToolchain(fixture.repositoryRoot, buildOptions(fixture));
  } finally {
    restoreEnvironment(ambient);
  }
  const firstManifest = await readFile(join(first.root, "toolchain-manifest.json"), "utf8");
  assert.equal(first.packages.tsts.version, "0.0.0");
  assert.match(await readFile(join(first.packages.tsts.root, "dist/index.js"), "utf8"), /@tsoniclang\/tsts:A/u);
  assert.equal(
    await readFile(join(fixture.repositoryRoot, "tools/tsts/dist/index.js"), "utf8"),
    await readFile(join(first.packages.tsts.root, "dist/index.js"), "utf8"),
  );
  assert.equal(first.manifest.schemaVersion, 6);
  const original = join(fixture.repositoryRoot, "vendor/typescript-go/tsc/cmd/tsc/main.go");
  assert.equal(await readFile(original, "utf8"), "package main\n\nfunc main() {}\n");
  assert.notEqual(first.manifest.source.digest, first.manifest.source.pristineDigest);
  assert.equal(Object.hasOwn(first.manifest, "hostPlatform"), false);
  assert.deepEqual(
    first.manifest.goModules.modules.map(({ path, version }) => `${path}@${version}`),
    [
      "example.com/dependency@v1.2.3",
      `github.com/microsoft/TypeScript/tsc@${first.manifest.tsgoAuthority.version}`,
    ],
  );
  assert.deepEqual(
    first.manifest.goModules.queries.map(({ key }) => key),
    ["gotots-tools", "typescript-go-product", "typescript-go-tool"],
  );
  assert.match(
    await readFile(join(first.packages.targetTypeScript.root, "dist", "index.js"), "utf8"),
    /@tsonic\/target-typescript:A/u,
  );
  assert.deepEqual(
    first.packages.targetTypeScript.dependencies.map(({ key }) => key),
    ["sourceCore", "targetApi", "tsts", "typeScriptRuntime"],
  );
  assert.equal(
    await readFile(join(first.distributionRoot, "gostdlib", "dist", "index.js"), "utf8"),
    await readFile(join(first.packages.gostdlib.root, "dist", "index.js"), "utf8"),
  );
  const distribution = first.manifest.distribution;
  for (const key of ["coreResolution", "goAbiResolution"]) {
    const selected = distribution.dependencies.find(entry => entry.key === key);
    assert.ok(selected);
    assert.equal(selected.version, "0.0.0");
    assert.equal(Object.hasOwn(first.packages, key), false);
    assert.deepEqual(selected.dependencies.map(entry => entry.key),
      key === "goAbiResolution" ? ["coreResolution"] : []);
  }
  for (const path of [
    join(first.goRoot, "version-link"),
    join(first.goRoot, "source-link"),
    join(first.nodeRoot, "npm", "bin", "npm-alias.mjs"),
  ]) {
    assert.equal((await lstat(path)).isSymbolicLink(), false, path);
  }
  assert.equal(
    first.manifest.tsgoAuthority.sourceRevision,
    first.manifest.selection.submodules.find(({ path }) =>
      path === "vendor/typescript-go"
    ).gitlink,
  );
  assert.equal(first.manifest.tsgoAuthority.module, "github.com/microsoft/TypeScript/tsc");

  const originalLocaleCompare = String.prototype.localeCompare;
  String.prototype.localeCompare = () => { throw new Error("locale ordering is forbidden"); };
  let second;
  try {
    second = await buildToolchain(fixture.repositoryRoot, buildOptions(fixture));
  } finally {
    String.prototype.localeCompare = originalLocaleCompare;
  }
  assert.equal(second.digest, first.digest);
  assert.equal(await readFile(join(second.root, "toolchain-manifest.json"), "utf8"), firstManifest);

  await writeFile(
    join(fixture.repositoryRoot, "tools", "typescript-runtime", "dist", "index.js"),
    "export const identity = 'live mutation';\n",
    "utf8",
  );
  await writeFile(
    join(fixture.repositoryRoot, "vendor", "typescript-go", "tsc", "cmd", "tsc", "main.go"),
    "package main\n\nfunc main() { panic(\"live mutation\") }\n",
    "utf8",
  );
  const installed = join(fixture.repositoryRoot, ".temp", "installed-runtime");
  await installToolchainPackage(first, "typeScriptRuntime", installed);
  assert.match(
    await readFile(
      join(installed, "node_modules", "@tsonic", "typescript-runtime", "dist", "index.js"),
      "utf8",
    ),
    /:A/u,
  );
  assert.match(await readFile(join(first.sourceRoot, "cmd", "tsc", "main.go"), "utf8"), /func main\(\) \{ println\(42\) \}/u);
  assert.deepEqual(
    await readdir(join(fixture.repositoryRoot, ".temp", "toolchain-builds")),
    [],
  );
  await removeToolchainFixtures(fixture);
});

test("historical open needs no bootstrap and rejects every sealed mutation class", async () => {
  const fixture = await createToolchainFixture("lifecycle-");
  const handle = await buildToolchain(fixture.repositoryRoot, buildOptions(fixture));
  for (const [source, preserved] of [
    [fixture.goRoot, "bootstrap-go"],
    [dirname(dirname(fixture.bootstrapNode)), "bootstrap-node"],
    [fixture.npmRoot, "bootstrap-npm"],
    [resolve(fixture.goModuleCache, "../.."), "bootstrap-gopath"],
  ]) {
    await rename(source, join(fixture.repositoryRoot, ".temp", `preserved-${preserved}`));
  }
  const reopened = await openExact(fixture, handle);
  assert.equal(reopened.digest, handle.digest);
  assert.match(run(reopened.binaries.go, ["version"], toolchainEnvironment(reopened)), /go1\.28-devel_12345678/u);
  assert.match(
    run(
      reopened.binaries.go,
      ["list", "-deps", "-json", "./cmd/tsc"],
      toolchainEnvironment(reopened),
      reopened.sourceRoot,
    ),
    /example\.com\/dependency/u,
  );
  assert.match(run(reopened.binaries.node, ["--version"], toolchainEnvironment(reopened)), /^v/u);
  assert.equal(
    run(reopened.binaries.npm, ["--version"], toolchainEnvironment(reopened)).trim(),
    "10.0.0",
  );
  assert.equal(
    run(reopened.binaries.esbuild, ["--version"], toolchainEnvironment(reopened)).trim(),
    "0.28.2",
  );

  const module = reopened.manifest.goModules.modules[0];
  for (const path of [
    join(reopened.packages.driver.root, "dist", "index.js"),
    reopened.binaries.gotots,
    reopened.binaries.esbuild,
    reopened.binaries.executableScope,
    reopened.binaries.tsgoAstPrinter,
    reopened.binaries.tsgo,
    reopened.binaries.go,
    reopened.binaries.node,
    reopened.binaries.npm,
    join(reopened.goRoot, "src", "identity.txt"),
    join(reopened.goModuleCache, module.sourceRoot, module.sourceFiles[0]),
    join(reopened.goModuleCache, module.metadata.zip),
    join(reopened.sourceRoot, "cmd", "tsc", "main.go"),
    join(reopened.distributionRoot, "gostdlib", "node_modules", "@types", "node", "index.d.ts"),
    join(reopened.distributionRoot, "gostdlib", "node_modules", "@tsonic", "core", "types.d.ts"),
    join(reopened.distributionRoot, "gostdlib", "node_modules", "@gotots", "abi", "layout.d.ts"),
  ]) {
    await mutateAndRestore(path, async () => {
      await assert.rejects(openExact(fixture, reopened), /membership|content|digest|differs/u);
    });
  }

  const moduleParent = dirname(join(reopened.goModuleCache, module.sourceRoot, module.sourceFiles[0]));
  await moveAndRestore(
    join(reopened.distributionRoot, "gostdlib/node_modules/@tsonic/core/types.d.ts"),
    join(fixture.repositoryRoot, ".temp", "preserved-core-types.d.ts"),
    async () => assert.rejects(openExact(fixture, reopened), /membership|ENOENT/u),
  );
  await withWritable(moduleParent, async () => {
    const extra = join(moduleParent, "unowned.go");
    await writeFile(extra, "package dependency\n", "utf8");
    await assert.rejects(openExact(fixture, reopened), /membership/u);
    await rename(extra, join(fixture.repositoryRoot, ".temp", "preserved-unowned-module.go"));
  });
  await moveAndRestore(
    join(reopened.goModuleCache, module.metadata.info),
    join(fixture.repositoryRoot, ".temp", "preserved-module-info"),
    async () => assert.rejects(openExact(fixture, reopened), /membership|ENOENT/u),
  );
  const npmBin = join(reopened.nodeRoot, "npm", "bin");
  await withWritable(npmBin, async () => {
    const extra = join(npmBin, "unowned.mjs");
    await writeFile(extra, "export {};\n", "utf8");
    await assert.rejects(openExact(fixture, reopened), /membership/u);
    await rename(extra, join(fixture.repositoryRoot, ".temp", "preserved-unowned-npm.mjs"));
  });
  await moveAndRestore(
    join(npmBin, "npm-alias.mjs"),
    join(fixture.repositoryRoot, ".temp", "preserved-npm-alias.mjs"),
    async () => assert.rejects(openExact(fixture, reopened), /membership|ENOENT/u),
  );
  await hardlinkAndRestore(
    join(reopened.packages.driver.root, "dist", "index.js"),
    join(fixture.repositoryRoot, ".temp", "hardlink-evidence"),
    async () => assert.rejects(openExact(fixture, reopened), /hard link/u),
  );
  await removeToolchainFixtures(fixture);
});

test("construction rejects incomplete, escaping, colliding, and duplicate inputs", async () => {
  const fixtures = [];
  const missing = await createToolchainFixture("missing-");
  fixtures.push(missing);
  await assert.rejects(buildToolchain(missing.repositoryRoot, {}), /Explicit Go, Go module cache, Node, npm/u);

  for (const invalid of [{ root: "vendor/typescript-go" }, { package: "./cmd/tsgo" }]) {
    const stale = await createToolchainFixture("stale-compiler-", invalid);
    fixtures.push(stale);
    await assert.rejects(buildToolchain(stale.repositoryRoot, buildOptions(stale)), /pinned compiler command/u);
  }

  const escapingGo = await createToolchainFixture("escaping-go-");
  fixtures.push(escapingGo);
  const external = join(escapingGo.repositoryRoot, ".temp", "external-go-bytes");
  await writeFile(external, "external\n", "utf8");
  await symlink(external, join(escapingGo.goRoot, "escaping-link"));
  await assert.rejects(buildToolchain(escapingGo.repositoryRoot, buildOptions(escapingGo)), /symlink .* escapes/u);

  const escapingNpm = await createToolchainFixture("escaping-npm-");
  fixtures.push(escapingNpm);
  const externalNpm = join(escapingNpm.repositoryRoot, ".temp", "external-npm-bytes");
  await writeFile(externalNpm, "external\n", "utf8");
  await symlink(externalNpm, join(escapingNpm.npmRoot, "escaping-link"));
  await assert.rejects(buildToolchain(escapingNpm.repositoryRoot, buildOptions(escapingNpm)), /symlink .* escapes/u);

  for (const [prefix, control, pattern] of [
    ["wrong-sum-", { downloadSum: `h1:${"B".repeat(43)}=` }, /differs from selection/u],
    ["wrong-version-", { downloadVersion: "v9.9.9" }, /differs from selection/u],
    ["collision-", { collision: true }, /collides/u],
  ]) {
    const fixture = await createToolchainFixture(prefix);
    fixtures.push(fixture);
    await writeFile(fixture.moduleControl, JSON.stringify(control), "utf8");
    await assert.rejects(buildToolchain(fixture.repositoryRoot, buildOptions(fixture)), pattern);
  }

  const nested = await createToolchainFixture("nested-");
  fixtures.push(nested);
  await writeFile(join(nested.npmRoot, "control.json"), JSON.stringify({ nested: true }), "utf8");
  await assert.rejects(buildToolchain(nested.repositoryRoot, buildOptions(nested)), /nested node_modules/u);
  assert.equal((await lstat(join(nested.repositoryRoot, ".temp", "toolchain-builds"))).isDirectory(), true);
  assert.ok((await readdir(join(nested.repositoryRoot, ".temp", "toolchain-builds"))).length > 0);
  await removeToolchainFixtures(...fixtures);
});

test("selection uses clean committed authority and rejects index or untracked state", async () => {
  const fixtures = [];
  const stale = await createToolchainFixture("stale-head-");
  fixtures.push(stale);
  await advanceSelection(stale, "tools/tsonic-typescript", "B", false);
  await assert.rejects(buildToolchain(stale.repositoryRoot, buildOptions(stale)), /superproject authority is not clean/u);

  const mismatch = await createToolchainFixture("stale-checkout-");
  fixtures.push(mismatch);
  const submodule = join(mismatch.repositoryRoot, "tools", "tsonic-typescript");
  await writeFile(join(submodule, "selection.txt"), "B\n", "utf8");
  runGit(submodule, ["add", "selection.txt"]);
  runGit(submodule, [
    "-c", "user.name=TSTS Tests", "-c", "user.email=tsts-tests@example.invalid",
    "commit", "--quiet", "-m", "unselected B",
  ]);
  await assert.rejects(
    buildToolchain(mismatch.repositoryRoot, buildOptions(mismatch)),
    /superproject authority is not clean|expected committed gitlink/u,
  );

  const indexOnly = await createToolchainFixture("index-only-");
  fixtures.push(indexOnly);
  selectGitlink(indexOnly.repositoryRoot, "tools/tsonic-typescript", "1".repeat(40));
  await assert.rejects(buildToolchain(indexOnly.repositoryRoot, buildOptions(indexOnly)), /superproject authority is not clean/u);

  const untracked = await createToolchainFixture("untracked-");
  fixtures.push(untracked);
  await writeFile(join(untracked.repositoryRoot, "untracked-config.json"), "{}\n", "utf8");
  await assert.rejects(buildToolchain(untracked.repositoryRoot, buildOptions(untracked)), /superproject authority is not clean/u);
  await removeToolchainFixtures(...fixtures);
});

test("every committed superproject entry perturbs toolchain authority", async () => {
  const fixture = await createToolchainFixture("derived-output-");
  const stateRoot = join(fixture.repositoryRoot, ".temp", "authority-state");
  await prepareToolchainState(stateRoot);
  const environment = exactAuthorityEnvironment(fixture.hostUtilityPath, stateRoot);
  const before = await verifyRepositoryAuthority(fixture.repositoryRoot, environment);

  await mkdir(join(fixture.repositoryRoot, "authority-extension"), { recursive: true });
  await writeFile(
    join(fixture.repositoryRoot, "authority-extension", "selection.ts"),
    "export {};\n",
    "utf8",
  );
  runGit(fixture.repositoryRoot, ["add", "authority-extension"]);
  runGit(fixture.repositoryRoot, [
    "-c", "user.name=TSTS Tests", "-c", "user.email=tsts-tests@example.invalid",
    "commit", "--quiet", "-m", "commit derived product",
  ]);
  const afterDerivedCommit = await verifyRepositoryAuthority(
    fixture.repositoryRoot,
    environment,
  );
  assert.notEqual(
    afterDerivedCommit.superprojectAuthorityDigest,
    before.superprojectAuthorityDigest,
  );

  await writeFile(join(fixture.repositoryRoot, "selection.txt"), "B\n", "utf8");
  runGit(fixture.repositoryRoot, ["add", "selection.txt"]);
  runGit(fixture.repositoryRoot, [
    "-c", "user.name=TSTS Tests", "-c", "user.email=tsts-tests@example.invalid",
    "commit", "--quiet", "-m", "change product authority",
  ]);
  const afterAuthorityCommit = await verifyRepositoryAuthority(
    fixture.repositoryRoot,
    environment,
  );
  assert.notEqual(
    afterAuthorityCommit.superprojectAuthorityDigest,
    afterDerivedCommit.superprojectAuthorityDigest,
  );
  await removeToolchainFixtures(fixture);
});

test("selector replacement cannot change an opened or target-selected historical root", async () => {
  const fixture = await createToolchainFixture("selector-");
  const first = await buildToolchain(fixture.repositoryRoot, buildOptions(fixture));
  const opened = await openSelectedToolchain(fixture.repositoryRoot);
  const targetRoot = join(fixture.repositoryRoot, ".temp", "target");
  await mkdir(targetRoot, { recursive: true });
  await writeFile(join(targetRoot, "program.ts"), "export {};\n", "utf8");
  await sealTargetManifest(targetRoot, digestA, digestB, first.digest);

  await advanceSelection(fixture, "tools/tsonic-typescript", "B");
  const second = await buildToolchain(fixture.repositoryRoot, buildOptions(fixture));
  assert.notEqual(second.digest, first.digest);
  assert.match(await readFile(join(opened.packages.targetTypeScript.root, "dist", "index.js"), "utf8"), /:A/u);
  assert.equal((await openSelectedToolchain(fixture.repositoryRoot)).digest, second.digest);

  const target = await verifyTargetManifest(targetRoot, digestA, digestB);
  const historical = await openToolchain(fixture.repositoryRoot, {
    digest: target.toolchainDigest,
    root: join(fixture.repositoryRoot, ".temp", "toolchains", target.toolchainDigest),
  });
  assert.equal(historical.digest, first.digest);

  await mutateAndRestore(join(targetRoot, "program.ts"), async () => {
    await assert.rejects(verifyTargetManifest(targetRoot, digestA, digestB), /content, type, or membership/u);
  });
  await hardlinkAndRestore(
    join(targetRoot, "program.ts"),
    join(fixture.repositoryRoot, ".temp", "target-hardlink"),
    async () => assert.rejects(verifyTargetManifest(targetRoot, digestA, digestB), /hard link/u),
  );
  await replaceFileWithDirectory(join(targetRoot, "program.ts"), async () => {
    await assert.rejects(verifyTargetManifest(targetRoot, digestA, digestB), /content, type, or membership/u);
  });
  await removeToolchainFixtures(fixture);
});

test("product consumers have one immutable path and a closed environment", async () => {
  const environment = exactToolchainEnvironment({
    goRoot: "/artifact/go-root",
    nodeRoot: "/artifact/node-runtime",
    goModuleCache: "/artifact/go-module-cache/pkg/mod",
    stateRoot: "/state",
    profile: { goos: "linux", goarch: "amd64", cgo: false },
  });
  assert.equal(environment.PATH, "/artifact/node-runtime/bin:/artifact/go-root/bin");
  assert.equal(environment.GOMODCACHE, "/artifact/go-module-cache/pkg/mod");
  assert.equal(environment.GOPROXY, "off");
  assert.equal(environment.GOSUMDB, "off");
  assert.equal(environment.GOENV, "off");
  assert.equal(environment.GOFLAGS, "-mod=readonly -buildvcs=false");
  assert.equal(environment.HOME, "/state/home");
  assert.equal(environment.NODE_OPTIONS, `--max-old-space-size=${process.env.TSTS_NODE_OLD_SPACE_MIB}`);
  assert.equal(environment.GOMEMLIMIT, process.env.TSTS_GO_MEMORY_LIMIT);
  assert.equal(environment.GOMAXPROCS, process.env.TSTS_GO_MAX_PROCS);
  assert.notEqual(environment.NPM_CONFIG_GLOBALCONFIG, environment.NPM_CONFIG_USERCONFIG);

  const repositoryRoot = resolve(".");
  for (const script of [
    "assemble.mjs", "construct-toolchain.mjs", "open-selected-toolchain.mjs",
    "seal-executable.mjs", "target.mjs",
    "verify-target-manifest.mjs", "verify-typescript-target.mjs", "verify-generated-storage.mjs",
  ]) {
    assert.match(await readFile(join(repositoryRoot, "scripts", script), "utf8"), /\.\/toolchain\.mjs/u, script);
  }
  for (const script of [
    "build.sh", "check-scalar.sh", "replay.sh", "run-exact-toolchain.sh", "target.mjs",
    "verify-typescript-target.mjs", "verify-generated-storage.mjs", "assemble.mjs", "differential.mjs",
    "seal-executable.mjs",
  ]) {
    const text = await readFile(join(repositoryRoot, "scripts", script), "utf8");
    assert.doesNotMatch(text, /\.temp\/tool-runtime|\.temp\/bin|go tool tsgo|hostPlatform/u, script);
    assert.doesNotMatch(text, /spawnSync\(\s*["'](?:node|npm|go|tsc)["']/u, script);
  }
  assert.match(
    await readFile(join(repositoryRoot, "scripts", "run-exact-toolchain.sh"), "utf8"),
    /GOMEMLIMIT="\$TSTS_GO_MEMORY_LIMIT" GOMAXPROCS="\$TSTS_GO_MAX_PROCS"/u,
  );
  assert.match(
    await readFile(join(repositoryRoot, "scripts", "run-guarded.sh"), "utf8"),
    /go_memory_limit="4GiB"[\s\S]*node_old_space_mib="10240"/u,
  );
});

test("product check isolates guarded phase lifetimes", async () => {
  const repositoryRoot = resolve(".");
  const check = await readFile(join(repositoryRoot, "scripts", "check.sh"), "utf8");
  assert.doesNotMatch(check, /TSTS_GUARDED=1/u);
  assert.match(check, /product check must own fresh assembly, toolchain, product, and replay guards/u);

  const testGuard = check.indexOf('"$root/scripts/run-guarded.sh"');
  const testCommand = check.indexOf(' --test --test-concurrency=1 "$root"/test/*.test.mjs');
  const build = check.indexOf('"$root/scripts/build.sh"');
  const replay = check.indexOf('"$root/scripts/replay.sh"');
  assert.ok(testGuard >= 0, "assembly tests lack their guard");
  assert.match(check, /if \[\[ "\$\{TSTS_ASSEMBLY_GUARDED:-0\}" = "1" \]\]; then\s+exec "\$host\/env" -i/u);
  assert.match(check, /TSTS_ASSEMBLY_GUARDED=1[^\n]*run-guarded\.sh/u);
  assert.ok(testCommand > check.indexOf('TSTS_ASSEMBLY_GUARDED:-0'), "assembly test command lacks its guarded branch");
  assert.ok(build > testGuard, "build does not follow the assembly-test transaction");
  assert.ok(replay > build, "replay does not follow the build transaction");
  assert.equal(check.match(/run-guarded\.sh/gu)?.length, 1);

  const buildScript = await readFile(join(repositoryRoot, "scripts", "build.sh"), "utf8");
  assert.match(
    buildScript,
    /TSTS_BUILD_TRANSACTION=toolchain[\s\S]*run-guarded\.sh[\s\S]*TSTS_BUILD_TRANSACTION=product[\s\S]*run-guarded\.sh/u,
  );
  assert.equal(buildScript.match(/run-guarded\.sh/gu)?.length, 2);
  assert.match(
    buildScript,
    /build_transaction="\$\{TSTS_BUILD_TRANSACTION:-\}"[\s\S]*toolchain\|product[\s\S]*guarded build transaction must be toolchain or product/u,
  );
  assert.match(
    buildScript,
    /if \[\[ "\$build_transaction" = "toolchain" \]\]; then[\s\S]*construct-toolchain\.mjs[\s\S]*exit 0\s+fi[\s\S]*open-selected-toolchain\.mjs/u,
  );
  const constructor = buildScript.indexOf("construct-toolchain.mjs");
  const opener = buildScript.indexOf("open-selected-toolchain.mjs");
  assert.ok(constructor >= 0, "toolchain transaction lacks its constructor");
  assert.ok(opener > constructor, "product transaction does not follow construction");
  assert.equal(buildScript.match(/construct-toolchain\.mjs/gu)?.length, 1);
  assert.equal(buildScript.match(/open-selected-toolchain\.mjs/gu)?.length, 1);
  const phases = [
    "source-usage", "core-contract-proof", "target-proof", "package-state-proof",
    "array-storage-proof", "provider-storage-proof", "memory-views-proof",
    "generation", "target", "typecheck",
  ];
  const measured = buildScript.slice(buildScript.indexOf("run_measured_toolchain()"));
  assert.ok(measured.includes(phases.join("|") + ") ;;"));
  assert.match(measured, /phase=%s elapsed=%s peak_rss_kib=%s/u);
  assert.deepEqual(
    Array.from(measured.matchAll(/\brun_measured_toolchain ([\w-]+)\b/gu), match => match[1]),
    phases,
  );
  assert.match(measured, /run_measured_toolchain source-usage \\\n\s*"\$go" -C "\$immutable_distribution" test -count=1 -v "\$root"\/test\/source-usage\/\*\.go \\\n\s*-args -source "\$immutable_source" -profile "\$root\/gotots\.json"/u);
  assert.match(buildScript, /verify-generated-storage\.mjs" \\\n\s*"\$root" "\$host\/git" array-storage/u);
  const packageStateProof = await readFile(join(repositoryRoot, "scripts", "verify-generated-storage.mjs"), "utf8");
  assert.doesNotMatch(packageStateProof, /process\.env\.TSTS_HOST_PLATFORM_PATH/u);

  const constructorScript = await readFile(
    join(repositoryRoot, "scripts", "construct-toolchain.mjs"),
    "utf8",
  );
  assert.match(constructorScript, /await buildToolchain\(/u);
  assert.doesNotMatch(constructorScript, /createDistributionWorkspace|openSelectedToolchain/u);
  const openerScript = await readFile(
    join(repositoryRoot, "scripts", "open-selected-toolchain.mjs"),
    "utf8",
  );
  assert.match(openerScript, /await openSelectedToolchain\(/u);
  assert.match(openerScript, /await createDistributionWorkspace\(/u);
  assert.doesNotMatch(openerScript, /buildToolchain/u);

  const scalarScript = await readFile(join(repositoryRoot, "scripts", "check-scalar.sh"), "utf8");
  assert.match(
    scalarScript,
    /TSTS_SCALAR_TRANSACTION=toolchain[\s\S]*run-guarded\.sh[\s\S]*TSTS_SCALAR_TRANSACTION=product[\s\S]*run-guarded\.sh/u,
  );
  assert.equal(scalarScript.match(/run-guarded\.sh/gu)?.length, 2);
  assert.equal(scalarScript.match(/construct-toolchain\.mjs/gu)?.length, 1);
  assert.equal(scalarScript.match(/open-selected-toolchain\.mjs/gu)?.length, 1);

  const replayScript = await readFile(join(repositoryRoot, "scripts", "replay.sh"), "utf8");
  assert.match(replayScript, /TSTS_GUARDED=1[\s\S]*run-guarded\.sh/u);
  assert.equal(replayScript.match(/run-guarded\.sh/gu)?.length, 1);
});

test("exact toolchain retains the guarded process envelope", async () => {
  const root = await mkdtemp(resolve(".temp", "resource-envelope-"));
  const nodeRoot = join(root, "node-runtime");
  const goRoot = join(root, "go-root");
  const moduleCache = join(root, "go-module-cache", "pkg", "mod");
  const stateRoot = join(root, "state");
  await mkdir(join(nodeRoot, "bin"), { recursive: true });
  await mkdir(join(goRoot, "bin"), { recursive: true });
  await mkdir(moduleCache, { recursive: true });
  await mkdir(stateRoot, { recursive: true });
  const probe = join(root, "probe.sh");
  await writeFile(probe, `#!/bin/sh
printf 'GOMEMLIMIT=%s\n' "$GOMEMLIMIT"
printf 'GOMAXPROCS=%s\n' "$GOMAXPROCS"
printf 'GOFLAGS=%s\n' "$GOFLAGS"
printf 'NODE_OPTIONS=%s\n' "$NODE_OPTIONS"
printf 'PATH=%s\n' "$PATH"
printf 'AMBIENT=%s\n' "\${AMBIENT_POISON-}"
`, "utf8");
  await chmod(probe, 0o755);
  const script = resolve("scripts", "run-exact-toolchain.sh");
  const host = resolve(realHostUtilities);
  const environment = {
    ...process.env,
    TSTS_GO_MEMORY_LIMIT: "4GiB",
    TSTS_GO_MAX_PROCS: "2",
    TSTS_NODE_OLD_SPACE_MIB: "10240",
    AMBIENT_POISON: "must-not-survive",
  };
  const result = spawnSync(
    join(host, "bash"),
    [script, host, nodeRoot, goRoot, moduleCache, stateRoot, probe],
    { encoding: "utf8", env: environment },
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, [
    "GOMEMLIMIT=4GiB",
    "GOMAXPROCS=2",
    "GOFLAGS=-mod=readonly -buildvcs=false",
    "NODE_OPTIONS=--max-old-space-size=10240",
    `PATH=${join(nodeRoot, "bin")}:${join(goRoot, "bin")}`,
    "AMBIENT=",
    "",
  ].join("\n"));

  const missing = { ...environment };
  delete missing.TSTS_GO_MEMORY_LIMIT;
  const rejected = spawnSync(
    join(host, "bash"),
    [script, host, nodeRoot, goRoot, moduleCache, stateRoot, probe],
    { encoding: "utf8", env: missing },
  );
  assert.notEqual(rejected.status, 0);
  assert.match(rejected.stderr, /guarded Go memory limit is absent/u);
  await removeSuccessfulScratchTree(resolve("."), root);
});

const realGo = process.env.TSTS_GO_BUILDER;
const realModuleCache = process.env.TSTS_GO_MODULE_CACHE;
const realHostUtilities = process.env.TSTS_HOST_PLATFORM_PATH;
test("real external module closure rebuilds and loads offline", async () => {
  for (const [name, value] of Object.entries({
    TSTS_GO_BUILDER: realGo,
    TSTS_GO_MODULE_CACHE: realModuleCache,
    TSTS_HOST_PLATFORM_PATH: realHostUtilities,
  })) {
    assert.equal(typeof value, "string", `${name} must select exact integration evidence`);
    assert.notEqual(value.length, 0, `${name} must select exact integration evidence`);
  }
  const root = await mkdtemp(resolve(".temp", "real-go-closure-"));
  const stagedRoot = join(root, "root");
  const targetCache = join(stagedRoot, "go-module-cache", "pkg", "mod");
  const stateRoot = join(root, "state");
  await mkdir(stagedRoot, { recursive: true });
  await prepareToolchainState(stateRoot);
  const profile = { goos: "linux", goarch: "amd64", cgo: false, tags: ["noasm"] };
  const goRoot = resolve(realGo, "../..");
  const nodeRoot = resolve(process.execPath, "../..");
  const bootstrapEnvironment = exactToolchainEnvironment({
    goRoot,
    nodeRoot,
    goModuleCache: resolve(realModuleCache),
    stateRoot,
    profile,
    hostUtilityPath: "/usr/bin",
  });
  const stagedEnvironment = exactToolchainEnvironment({
    goRoot,
    nodeRoot,
    goModuleCache: targetCache,
    stateRoot,
    profile,
    hostUtilityPath: "/usr/bin",
  });
  const modules = await stageGoModuleCache({
    repositoryRoot: resolve("."),
    bootstrapRoot: resolve(realModuleCache),
    targetRoot: targetCache,
    goExecutable: resolve(realGo),
    profile,
    bootstrapEnvironment,
    stagedEnvironment,
  });
  assert.ok(modules.modules.some((module) => module.path === "github.com/zeebo/xxh3"));
  assert.ok(modules.modules.some((module) =>
    module.path === "github.com/microsoft/TypeScript/tsc" &&
    module.uses.includes("typescript-go-tool")
  ));
  await assembleTypeScriptGoSource({
    repositoryRoot: resolve("."),
    stagedRoot,
    goExecutable: resolve(realGo),
    profile,
    buildEnvironment: stagedEnvironment,
    authorityEnvironment: exactAuthorityEnvironment(resolve(realHostUtilities), stateRoot),
    goModules: modules,
  });
  const cache = await readdir(targetCache, { recursive: true, withFileTypes: true });
  const members = new Set(modules.files);
  for (const entry of cache) {
    if (entry.isDirectory()) continue;
    const path = relative(targetCache, join(entry.parentPath, entry.name));
    assert.ok(members.delete(path), `Unowned file in offline Go cache: ${path}`);
  }
  assert.equal(members.size, 0, "selected module files disappeared from the offline cache");
  await removeSuccessfulScratchTree(resolve("."), root);
});

function openExact(fixture, handle) {
  return openToolchain(fixture.repositoryRoot, { digest: handle.digest, root: handle.root });
}

function run(command, arguments_, environment, cwd) {
  const result = spawnSync(command, arguments_, { cwd, encoding: "utf8", env: environment });
  if (result.error !== undefined) throw result.error;
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

function saveEnvironment(keys) {
  return new Map(keys.map((key) => [key, process.env[key]]));
}

function restoreEnvironment(saved) {
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

async function mutateAndRestore(path, action) {
  const before = await readFile(path);
  const mode = (await lstat(path)).mode & 0o777;
  await chmod(path, 0o755);
  await writeFile(path, Buffer.concat([before, Buffer.from("\nmutation\n")]));
  try { await action(); }
  finally { await writeFile(path, before); await chmod(path, mode); }
}

async function withWritable(path, action) {
  const mode = (await lstat(path)).mode & 0o777;
  await chmod(path, 0o755);
  try { await action(); } finally { await chmod(path, mode); }
}

async function moveAndRestore(path, preserved, action) {
  const parent = dirname(path);
  const mode = (await lstat(parent)).mode & 0o777;
  await chmod(parent, 0o755);
  await rename(path, preserved);
  try { await action(); }
  finally { await rename(preserved, path); await chmod(parent, mode); }
}

async function hardlinkAndRestore(path, evidenceRoot, action) {
  const bytes = await readFile(path);
  const mode = (await lstat(path)).mode & 0o777;
  const parent = dirname(path);
  const parentMode = (await lstat(parent)).mode & 0o777;
  await mkdir(evidenceRoot, { recursive: true });
  const original = join(evidenceRoot, "original");
  const alias = join(evidenceRoot, "alias");
  await chmod(parent, 0o755);
  await rename(path, original);
  await link(original, path);
  try { await action(); }
  finally {
    await rename(path, alias);
    await writeFile(path, bytes);
    await chmod(path, mode);
    await chmod(parent, parentMode);
  }
}

async function replaceFileWithDirectory(path, action) {
  const parent = dirname(path);
  const parentMode = (await lstat(parent)).mode & 0o777;
  const preserved = `${path}.preserved`;
  await chmod(parent, 0o755);
  await rename(path, preserved);
  await mkdir(path);
  try { await action(); }
  finally {
    await rename(path, `${path}.directory-evidence`);
    await rename(preserved, path);
    await chmod(parent, parentMode);
  }
}
