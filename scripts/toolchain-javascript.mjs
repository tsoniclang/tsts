import { lstat, mkdir, readdir, readFile, rename, symlink } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { digestExactFiles } from "./package-artifact.mjs";
import { compilerSource, componentByKey, packageComponents } from "./toolchain-registry.mjs";

const installRoots = [
  ".", "tools/gotots/gostdlib", "tools/gotots/abi", "tools/typescript-runtime",
  "tools/tsonic-typescript",
];

export async function sdkMembers(root) {
  const files = [];
  for (const path of await readdir(root, { recursive: true })) {
    if (path === "dist" && (await lstat(join(root, path))).isDirectory()) continue;
    if (path !== "package.json" && path !== "dist/index.js" && !/^dist\/[\w-]+\.d\.ts$/u.test(path)) {
      throw new Error("Unexpected bootstrap SDK member: " + path);
    }
    files.push(path);
  }
  if (!files.includes("dist/index.js") || !files.includes("dist/api.d.ts") || !files.includes("package.json")) {
    throw new Error("Incomplete bootstrap SDK package");
  }
  return files.sort();
}

export async function verifyBootstrapSdk(repositoryRoot) {
  const pin = JSON.parse(await readFile(join(repositoryRoot, "bootstrap-sdk.json"), "utf8"));
  const root = join(repositoryRoot, componentByKey.get("tsts").source);
  if (!/^[a-f0-9]{40}$/u.test(pin.revision) || !(await lstat(root)).isDirectory()) {
    throw new Error("Invalid TSTS bootstrap SDK selection");
  }
  if (await digestExactFiles(root, await sdkMembers(root)) !== pin.packageDigest) {
    throw new Error("Bootstrap SDK package differs from the pinned build of " + pin.revision);
  }
  const printer = await digestExactFiles(join(repositoryRoot, compilerSource.repository), [
    "tools/scripts/tsc/ast.json",
    "packages/typescript/src/api/node/protocol.ts",
    "tsc/internal/ast/nodeflags.go",
  ]);
  if (printer !== pin.printerDigest) {
    throw new Error("Bootstrap SDK printer inputs differ from the selected Microsoft source");
  }
  return pin.packageDigest;
}

export async function buildJavaScriptPackages(repositoryRoot, tsgo, node, environment, runRoot, run) {
  const bootstrapDigest = await verifyBootstrapSdk(repositoryRoot);
  for (const path of installRoots) {
    run(node.npmExecutable, ["--prefix", join(repositoryRoot, path), "ci"],
      repositoryRoot, environment, `install ${path}`);
  }
  run(node.npmExecutable, ["--prefix", join(repositoryRoot, "tools/gotots/gostdlib"), "run", "core:resolve"],
    repositoryRoot, environment, "resolve canonical provider marker declarations");
  await bindPackageBuildDependencies(repositoryRoot, runRoot);
  for (const config of [
    "tools/gotots/gostdlib/test/runtime-package/tsconfig.json",
    "tools/gotots/gostdlib/tsconfig.json",
    "tools/gotots/externals/tsconfig.json",
    "tools/tsonic-typescript/packages/target-api/tsconfig.json",
    "tools/tsonic-typescript/packages/source-core/tsconfig.json",
    "tools/tsonic-typescript/packages/driver/tsconfig.json",
    "tools/gotots/abi/tsconfig.json",
    "tools/typescript-runtime/tsconfig.json",
    "tools/tsonic-typescript/tsconfig.json",
  ]) {
    run(tsgo, ["-p", join(repositoryRoot, config), "--pretty", "false"],
      repositoryRoot, environment, `build ${config}`);
  }
  return bootstrapDigest;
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
