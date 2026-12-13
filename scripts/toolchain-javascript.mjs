import { lstat, mkdir, readFile, rename, symlink } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { compilerSource, componentByKey, packageComponents } from "./toolchain-registry.mjs";

const installRoots = [
  ".", "tools/gotots/gostdlib", "tools/gotots/abi", "tools/typescript-runtime",
  "tools/tsts-legacy", "tools/tsonic", "tools/tsonic-typescript",
];

export async function verifyPrinterSchema(repositoryRoot) {
  const schema = join(repositoryRoot, componentByKey.get("tsts").source, "schema", "tsgo");
  const upstream = join(repositoryRoot, compilerSource.repository);
  for (const [input, source] of [
    ["print/ast.json", "tools/scripts/tsc/ast.json"],
    ["protocol.ts", "packages/typescript/src/api/node/protocol.ts"],
    ["nodeflags.go", "tsc/internal/ast/nodeflags.go"],
  ]) {
    const actual = await readFile(join(schema, input));
    if (!actual.equals(await readFile(join(upstream, source)))) {
      throw new Error(`Printer input '${input}' differs from the selected Microsoft source`);
    }
  }
}

export async function buildJavaScriptPackages(repositoryRoot, tsgo, node, environment, runRoot, run) {
  await verifyPrinterSchema(repositoryRoot);
  for (const path of installRoots) {
    run(node.npmExecutable, ["--prefix", join(repositoryRoot, path), "ci"],
      repositoryRoot, environment, `install ${path}`);
  }
  run(node.npmExecutable, ["--prefix", join(repositoryRoot, "tools/gotots/gostdlib"), "run", "core:resolve"],
    repositoryRoot, environment, "resolve canonical provider marker declarations");
  await bindPackageBuildDependencies(repositoryRoot, runRoot);
  const checker = join(repositoryRoot, componentByKey.get("tsts").source);
  run(tsgo, ["-p", join(checker, "tsconfig.json"), "--pretty", "false"],
    repositoryRoot, environment, "build checker and printer encoder");
  run(node.executable, [join(checker, "tools/package/copy-bundled-libraries.mjs")],
    repositoryRoot, environment, "install checker libraries");
  for (const config of [
    "tools/gotots/gostdlib/test/runtime-package/tsconfig.json",
    "tools/gotots/gostdlib/tsconfig.json",
    "tools/gotots/externals/tsconfig.json",
    "tools/tsonic/packages/target-api/tsconfig.json",
    "tools/tsonic/packages/source-core/tsconfig.json",
    "tools/tsonic/packages/host/tsconfig.json",
    "tools/gotots/abi/tsconfig.json",
    "tools/typescript-runtime/tsconfig.json",
    "tools/tsonic-typescript/tsconfig.json",
  ]) {
    run(tsgo, ["-p", join(repositoryRoot, config), "--pretty", "false"],
      repositoryRoot, environment, `build ${config}`);
  }
}

export async function bindPackageBuildDependencies(repositoryRoot, runRoot) {
  for (const selected of packageComponents) {
    for (const key of selected.dependencies) {
      const dependency = componentByKey.get(key);
      if (dependency.kind !== "package") continue;
      const destination = join(repositoryRoot, selected.source, "node_modules", dependency.name);
      const target = join(repositoryRoot, dependency.source);
      try {
        await lstat(destination);
        const preserved = join(runRoot, "prior-dependencies", selected.key, dependency.name);
        await mkdir(dirname(preserved), { recursive: true });
        await rename(destination, preserved);
      } catch (error) {
        if (error?.code !== "ENOENT") throw error;
      }
      await mkdir(dirname(destination), { recursive: true });
      await symlink(relative(dirname(destination), target), destination, "dir");
    }
  }
}
