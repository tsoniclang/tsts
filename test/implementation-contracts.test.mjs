import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { createHash } from "node:crypto";
import { dirname, join, relative, resolve } from "node:path";

const repositoryRoot = resolve(import.meta.dirname, "..");
const stalePathIdentity = /(?:^|\/)[0-9a-f]{32,}(?:\/|\.|$)/u;
const staleSymbolIdentity = /\$(?:goInterface(?:Method|Adapter|Bridge)?|go\$private)_[0-9a-f]{12,}/u;
const retiredPrivateMemberIdentity = /\$go\$private\$/u;
const retiredMonolithicInterfaceAdapter = /(?:^|\/)interface-adapters\.js/u;

test("implementation declarations select one shared source-core snapshot", async () => {
  const product = await readJson(join(repositoryRoot, "gotots.json"));
  assert.equal(product.schemaVersion, 6);
  const sources = product.implementations.certificationSources;
  assert.deepEqual(sources, ["implementations/certification/tsonic-core.d.ts"]);
  for (const source of sources) {
    assert.doesNotMatch(source, stalePathIdentity);
    assert.match(await readFile(join(repositoryRoot, source), "utf8"), /declare module "@tsonic\/core\/types\.js"/u);
  }

  const declarationFiles = await collectDeclarationFiles(join(repositoryRoot, "implementations"));
  const owners = [];
  for (const file of declarationFiles) {
    const source = await readFile(file, "utf8");
    if (/declare module "@tsonic\/core\//u.test(source)) {
      owners.push(relative(repositoryRoot, file));
    }
  }
  assert.deepEqual(owners, sources);
});

test("package implementations use semantic package and support identities", async () => {
  const product = await readJson(join(repositoryRoot, "gotots.json"));
  const contracts = product.implementations.packages;
  const sharedSources = product.implementations.certificationSources;
  assert.ok(Array.isArray(contracts) && contracts.length > 0);

  for (const relativeContract of contracts) {
    const contractPath = join(repositoryRoot, relativeContract);
    const bundleRoot = dirname(contractPath);
    const contract = await readJson(contractPath);
    assert.deepEqual(contract.compilation, { ...product.semantics, integers: "fixed64-bigint" }, relativeContract);
    const expectedSource = semanticSourcePath(contract.package);
    assert.equal(contract.source, expectedSource, relativeContract);
    assert.deepEqual(
      contract.certificationSources,
      [...new Set(contract.certificationSources)].sort(),
      relativeContract,
    );

    const tsconfig = await readJson(join(bundleRoot, contract.tsconfig));
    const sharedFiles = sharedSources.map((source) =>
      relative(bundleRoot, join(repositoryRoot, source)).replaceAll("\\", "/")
    );
    const expectedFiles = new Set([
      contract.source,
      ...contract.certificationSources,
      ...sharedFiles,
    ]);
    assert.deepEqual(new Set(tsconfig.files), expectedFiles, relativeContract);

    for (const relativeSource of [contract.source, ...contract.certificationSources]) {
      assert.doesNotMatch(relativeSource, stalePathIdentity, relativeContract);
      const source = await readFile(join(bundleRoot, relativeSource), "utf8");
      assert.doesNotMatch(source, staleSymbolIdentity, relativeSource);
      assert.doesNotMatch(source, retiredPrivateMemberIdentity, relativeSource);
      assert.doesNotMatch(source, retiredMonolithicInterfaceAdapter, relativeSource);
    }
  }
});

test("callable implementations use exact source and body identities", async () => {
  const product = await readJson(join(repositoryRoot, "gotots.json"));
  const contractRoot = join(repositoryRoot, product.implementations.root);
  const { modules: contracts } = await readJson(join(contractRoot, "implementations.lock.json"));
  assert.ok(Array.isArray(contracts) && contracts.length > 0);

  const identities = new Set();
  const outputs = new Set();
  const sourcePrograms = new Set();
  for (const contract of contracts) {
    const relativeContract = contract.source;
    const actual = await readFile(join(contractRoot, relativeContract));
    assert.equal(contract.sourceDigest, createHash("sha256").update(actual).digest("hex"));
    assert.equal(contract.output, "implementations/" + relativeContract);
    assert.deepEqual(contract.compilation, { ...product.semantics, integers: "fixed64-bigint" }, relativeContract);
    assert.equal(contract.schemaVersion, 6, relativeContract);
    assert.match(contract.sourceProgramDigest, /^[0-9a-f]{64}$/u);
    assert.equal(contract.sourceProgramDigest, product.implementations.execution.sourceProgramDigest);
    sourcePrograms.add(contract.sourceProgramDigest);
    assert.match(contract.output, /^implementations\/tsts\/.+\.ts$/u);
    assert.ok(!outputs.has(contract.output), contract.output);
    outputs.add(contract.output);
    const localCertificationSources = contract.certificationSources ?? [];
    assert.deepEqual(
      localCertificationSources,
      [...new Set(localCertificationSources)].sort(),
      relativeContract,
    );

    const sources = [contract.source, ...localCertificationSources];
    for (const relativeSource of sources) {
      assert.doesNotMatch(relativeSource, stalePathIdentity, relativeContract);
      const source = await readFile(join(contractRoot, relativeSource), "utf8");
      assert.doesNotMatch(source, staleSymbolIdentity, relativeSource);
      assert.doesNotMatch(source, retiredPrivateMemberIdentity, relativeSource);
      assert.doesNotMatch(source, retiredMonolithicInterfaceAdapter, relativeSource);
    }

    const sortedCallables = [...contract.callables].sort((left, right) => {
      if (left.sourceIdentity < right.sourceIdentity) {
        return -1;
      }
      if (left.sourceIdentity > right.sourceIdentity) {
        return 1;
      }
      return 0;
    });
    assert.deepEqual(contract.callables, sortedCallables, relativeContract);
    for (const callable of contract.callables) {
      assert.ok(!identities.has(callable.sourceIdentity), callable.sourceIdentity);
      identities.add(callable.sourceIdentity);
      assert.match(callable.sourceBodyDigest, /^[0-9a-f]{64}$/u);
      assert.ok(callable.sourceSignature.length > 0);
      assert.equal(Object.hasOwn(callable, "sourceDependencies"), false);
      assert.ok(callable.export.length > 0);
      if (callable.variant === "kernel") {
        assert.ok(callable.operations.length > 0);
        assert.deepEqual(callable.operations, [...new Set(callable.operations)].sort());
      } else {
        assert.equal(callable.variant, "source");
        assert.equal(callable.operations, undefined);
      }
    }
  }
  assert.equal(sourcePrograms.size, 1, "callable contracts select different source programs");
});

test("product runner imports the selected semantic package", async () => {
  const product = await readJson(join(repositoryRoot, "gotots.json"));
  const goMod = await readFile(join(repositoryRoot, product.source.root, "go.mod"), "utf8");
  const modulePath = /^module\s+(\S+)$/mu.exec(goMod)?.[1];
  assert.notEqual(modulePath, undefined);
  const packagePath = product.source.package.replace(/^\.\//u, "");
  const expectedImport = `./modules/${modulePath.replace(/[A-Z]/gu, letter => "!" + letter.toLowerCase())}/${packagePath}/main.js`;
  const runner = await readFile(join(repositoryRoot, "assembly/runner.ts"), "utf8");
  assert.ok(runner.includes(JSON.stringify(expectedImport)));
  assert.doesNotMatch(runner, stalePathIdentity);
});

test("product runner seals the fixed serial execution contract", async () => {
  const product = await readJson(join(repositoryRoot, "gotots.json"));
  assert.deepEqual(product.semantics, { evaluationOrder: "direct" });
  const { sourceProgramDigest, ...execution } = product.implementations.execution;
  assert.match(sourceProgramDigest, /^[0-9a-f]{64}$/u);
  const indexPath = "implementations/enclosing-index.ts";
  const indexSource = await readFile(join(repositoryRoot, indexPath));
  assert.deepEqual(execution, {
    package: product.source.package,
    mode: product.source.mode,
    boundedIntegers: "native",
    goroutines: "inline",
    enclosingIndex: {
      source: indexPath,
      sourceDigest: createHash("sha256").update(indexSource).digest("hex"),
    },
  });
  const scalar = await readJson(join(repositoryRoot, "test/scalar/gotots.json"));
  assert.equal(Object.hasOwn(scalar.implementations, "execution"), false);
  assert.equal(Object.hasOwn(scalar.semantics, "integers"), false);
  const runner = await readFile(join(repositoryRoot, "assembly/runner.ts"), "utf8");
  assert.match(
    runner,
    /import \{ state as osState \} from "@gotots\/gostdlib\/os\.js";/u,
  );
  assert.match(
    runner,
    /osState\.Args = osState\.Args\.append\(GoString\.empty, \[GoString\.fromText\("--singleThreaded"\)\]\);/u,
  );
  assert.equal(runner.match(/"--singleThreaded"/gu)?.length, 1);
  assert.doesNotMatch(runner, /process\.argv/u);
});

function semanticSourcePath(packageContract) {
  const version = packageContract.moduleVersion.length === 0
    ? ""
    : `@${packageContract.moduleVersion}`;
  const relativePackage = packageContract.importPath === packageContract.modulePath
    ? "_root"
    : packageContract.importPath.slice(packageContract.modulePath.length + 1);
  return `target/packages/${packageContract.modulePath.replace(/[A-Z]/gu, letter => "!" + letter.toLowerCase())}${version}/${relativePackage}/package.ts`;
}

async function readJson(path) {
  return JSON.parse(await readFile(path, "utf8"));
}

async function collectDeclarationFiles(root) {
  const result = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const path = join(root, entry.name);
    if (entry.isDirectory()) {
      result.push(...await collectDeclarationFiles(path));
    } else if (entry.isFile() && entry.name.endsWith(".d.ts")) {
      result.push(path);
    }
  }
  return result.sort();
}
