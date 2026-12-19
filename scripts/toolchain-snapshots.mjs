import { spawnSync } from "node:child_process";
import { COPYFILE_FICLONE } from "node:constants";
import { copyFile, lstat, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";

import { compareCodeUnits } from "./canonical-order.mjs";
import { verifyOfflineSourceClosure } from "./go-module-cache.mjs";
import { parseJsonSequence } from "./json-sequence.mjs";
import {
  copyPublishedPackage,
  digestExactFiles,
  validateRelativePath,
} from "./package-artifact.mjs";
import {
  distributionPath,
  sourceSnapshotPath,
} from "./toolchain-contract.mjs";
import { exactGoBuildEnvironment } from "./toolchain-environment.mjs";
import { assertFields, validateFileList } from "./toolchain-files.mjs";
import {
  componentByKey,
  distributionPackageComponents,
  compilerSource,
} from "./toolchain-registry.mjs";

export async function assembleCompilerDistribution({
  repositoryRoot,
  stagedRoot,
  packages,
  node,
  packageEnvironment,
  authorityEnvironment,
}) {
  const sourceRoot = join(repositoryRoot, "tools", "gotots");
  const targetRoot = join(stagedRoot, distributionPath);
  const trackedFiles = committedRegularFiles(
    sourceRoot,
    ["go.mod", "go.sum", "gostdlib", "externals"],
    false,
    authorityEnvironment,
  );
  await copyTrackedFiles(sourceRoot, targetRoot, trackedFiles);
  for (const key of ["gostdlib", "externals"]) {
    const selected = packages.find((record) => record.key === key);
    await mergeExactFiles(join(stagedRoot, selected.root), join(targetRoot, key), selected.files);
  }
  const dependencies = [];
  for (const component of distributionPackageComponents) {
    const relativeRoot = relative(targetRoot, join(stagedRoot, component.target))
      .split("\\").join("/");
    const artifact = await copyPublishedPackage({
      sourceRoot: join(repositoryRoot, component.source),
      targetRoot: join(stagedRoot, component.target),
      expectedName: component.name,
      npmExecutable: node.npmExecutable,
      environment: packageEnvironment,
    });
    dependencies.push({
      key: component.key,
      name: component.name,
      version: artifact.version,
      root: relativeRoot,
      files: artifact.files,
      digest: artifact.digest,
    });
  }
  for (const [index, component] of distributionPackageComponents.entries()) {
    const document = JSON.parse(await readFile(
      join(stagedRoot, component.target, "package.json"),
      "utf8",
    ));
    const declared = { ...(document.peerDependencies ?? {}), ...(document.dependencies ?? {}) };
    dependencies[index].dependencies = Object.freeze(component.dependencies.map((key) => {
      const owner = componentByKey.get(key);
      const selected = dependencies.find((record) => record.key === key);
      if (typeof declared[owner.name] !== "string" || selected === undefined) {
        throw new Error(
          `Distribution package '${component.name}' dependency '${owner.name}' is unresolved`,
        );
      }
      return Object.freeze({
        key,
        name: owner.name,
        requirement: declared[owner.name],
        version: selected.version,
      });
    }));
    Object.freeze(dependencies[index]);
  }
  const files = await listRegularFiles(targetRoot, "compiler distribution");
  return Object.freeze({
    root: distributionPath,
    trackedFiles: Object.freeze(trackedFiles),
    files: Object.freeze(files),
    digest: await digestExactFiles(targetRoot, files),
    dependencies: Object.freeze(dependencies),
  });
}

export async function assembleTypeScriptGoSource({
  repositoryRoot,
  stagedRoot,
  goExecutable,
  profile,
  buildEnvironment,
  authorityEnvironment,
  goModules,
}) {
  const sourceRoot = join(repositoryRoot, compilerSource.root);
  const targetRoot = join(stagedRoot, sourceSnapshotPath);
  const upstream = selectGoSourceFiles(sourceRoot, goExecutable, profile, buildEnvironment, false);
  const tracked = new Set(committedRegularFiles(sourceRoot, [], true, authorityEnvironment));
  const untracked = upstream.find(path => !tracked.has(path));
  if (untracked !== undefined) {
    throw new Error(`TypeScript-Go source closure '${untracked}' is not committed`);
  }
  await copyTrackedFiles(sourceRoot, targetRoot, upstream);
  const pristineDigest = await digestExactFiles(targetRoot, upstream);
  const revision = runCapture("git", ["rev-parse", "HEAD"], sourceRoot, authorityEnvironment,
    "identify pristine compiler").trim();
  const inputs = join(repositoryRoot, "compiler");
  const selection = JSON.parse(await readFile(join(inputs, "selection.json"), "utf8"));
  assertFields(selection, ["revision", "pristineDigest", "edits", "additions"], "compiler selection");
  if (selection.revision !== revision) throw new Error("Unexpected compiler revision");
  if (selection.pristineDigest !== pristineDigest) throw new Error("Wrong pristine compiler input");
  const { edits, additions } = selection;
  if (!Array.isArray(edits) || !Array.isArray(additions)) throw new Error("Invalid compiler changes");
  const expected = ["selection.json", ...additions].sort(compareCodeUnits);
  validateFileList(expected, "compiler inputs");
  const committed = committedRegularFiles(repositoryRoot, ["compiler"], false, authorityEnvironment);
  if (!isDeepStrictEqual(expected, await listRegularFiles(inputs, "compiler inputs")) ||
      !isDeepStrictEqual(expected.map(path => "compiler/" + path), committed)) {
    throw new Error("Unexpected compiler input inventory");
  }
  for (const path of additions) {
    if (!path.endsWith(".go") || tracked.has(path)) throw new Error(`Invalid compiler addition '${path}'`);
  }
  for (const { path } of edits) {
    if (!upstream.includes(path) || !path.endsWith(".go")) throw new Error(`'${path}' not a selected Go source`);
  }
  validateFileList(edits.map(edit => edit.path), "compiler edits");
  for (const edit of edits) {
    assertFields(edit, ["path", "changes"], "compiler edit");
    await applyCompilerChanges(join(targetRoot, edit.path), edit.changes);
  }
  await copyTrackedFiles(inputs, targetRoot, additions);
  const files = selectGoSourceFiles(targetRoot, goExecutable, profile, buildEnvironment, true);
  if (!isDeepStrictEqual(files, [...upstream, ...additions].sort(compareCodeUnits)) ||
      !isDeepStrictEqual(files, await listRegularFiles(targetRoot, "effective compiler"))) {
    throw new Error("Unexpected effective compiler closure");
  }
  await verifyOfflineSourceClosure({
    sourceRoot: targetRoot,
    goExecutable,
    profile,
    environment: buildEnvironment,
    expectedModules: goModules.modules,
  });
  return Object.freeze({
    root: sourceSnapshotPath,
    files: Object.freeze(files),
    pristineDigest,
    digest: await digestExactFiles(targetRoot, files),
  });
}

async function applyCompilerChanges(path, changes) {
  const source = (await readFile(path, "utf8")).split("\n");
  const output = [];
  let cursor = 0;
  if (!Array.isArray(changes) || changes.length === 0) throw new Error(`Missing compiler changes in '${path}'`);
  for (const change of changes) {
    assertFields(change, ["line", "before", "after"], "compiler change");
    const { line, before, after } = change;
    const start = line - 1;
    if (!Number.isSafeInteger(line) || start < cursor || start >= source.length ||
        !Array.isArray(before) || before.length === 0 || !Array.isArray(after) ||
        ![...before, ...after].every(text => typeof text === "string" && !text.includes("\n")) ||
        !isDeepStrictEqual(before, source.slice(start, start + before.length)) ||
        isDeepStrictEqual(before, after)) {
      throw new Error(`Invalid compiler preimage at '${path}:${line}'`);
    }
    output.push(...source.slice(cursor, start), ...after);
    cursor = start + before.length;
  }
  await writeFile(path, output.concat(source.slice(cursor)).join("\n"));
}

function selectGoSourceFiles(
  sourceRoot,
  goExecutable,
  profile,
  buildEnvironment,
  typecheck,
) {
  const output = runCapture(
    goExecutable,
    ["list", "-deps", ...(typecheck ? ["-export"] : []), ...tagArguments(profile), "-json", compilerSource.command],
    sourceRoot,
    exactGoBuildEnvironment(buildEnvironment, profile),
    "select TypeScript-Go source closure",
  );
  const files = new Set(["go.mod", "go.sum"]);
  const fields = [
    "GoFiles", "CgoFiles", "CFiles", "CXXFiles", "MFiles", "HFiles", "FFiles",
    "SFiles", "SwigFiles", "SwigCXXFiles", "SysoFiles", "EmbedFiles",
  ];
  for (const selected of parseJsonSequence(output, "TypeScript-Go source closure")) {
    if (!isRecord(selected) || typeof selected.Dir !== "string") {
      throw new Error("Go source closure contains an invalid package");
    }
    const directory = resolve(selected.Dir);
    if (directory !== sourceRoot && !directory.startsWith(`${sourceRoot}/`)) {
      continue;
    }
    for (const field of fields) {
      if (!Array.isArray(selected[field])) continue;
      for (const name of selected[field]) {
        const path = relative(sourceRoot, join(directory, name)).split("\\").join("/");
        validateRelativePath(path, "TypeScript-Go source closure");
        files.add(path);
      }
    }
  }
  return [...files].sort(compareCodeUnits);
}

function committedRegularFiles(repositoryRoot, paths, allowGitlinks, environment) {
  const result = runCapture(
    "git",
    ["-C", repositoryRoot, "ls-tree", "-r", "-z", "HEAD", "--", ...paths],
    repositoryRoot,
    environment,
    "read committed file membership",
  );
  const files = [];
  for (const entry of result.split("\0").filter((value) => value.length !== 0)) {
    const match = /^(100644|100755) blob [0-9a-f]+\t([^\t]+)$/u.exec(entry);
    if (match === null) {
      if (allowGitlinks && /^160000 commit [0-9a-f]+\t[^\t]+$/u.test(entry)) continue;
      throw new Error(`Committed member '${entry}' is not a regular file`);
    }
    files.push(validateRelativePath(match[2], "committed snapshot"));
  }
  return files.sort(compareCodeUnits);
}

async function copyTrackedFiles(sourceRoot, targetRoot, files) {
  for (const path of files) {
    const source = join(sourceRoot, path);
    const info = await lstat(source);
    if (!info.isFile() || info.nlink !== 1) {
      throw new Error(`Committed snapshot member '${path}' is not an unaliased regular file`);
    }
    const target = join(targetRoot, path);
    await mkdir(dirname(target), { recursive: true });
    await copyFile(source, target, COPYFILE_FICLONE);
  }
}

async function mergeExactFiles(sourceRoot, targetRoot, files) {
  for (const path of files) {
    const source = join(sourceRoot, path);
    const target = join(targetRoot, path);
    try {
      const existing = await readFile(target);
      if (!existing.equals(await readFile(source))) {
        throw new Error(`Distribution package member '${path}' conflicts with tracked content`);
      }
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
      await mkdir(dirname(target), { recursive: true });
      await copyFile(source, target, COPYFILE_FICLONE);
    }
  }
}

async function listRegularFiles(root, subject, directory = "") {
  const result = [];
  const entries = await readdir(join(root, directory), { withFileTypes: true });
  entries.sort((left, right) => compareCodeUnits(left.name, right.name));
  for (const entry of entries) {
    const path = directory.length === 0 ? entry.name : `${directory}/${entry.name}`;
    if (entry.isDirectory()) {
      result.push(...await listRegularFiles(root, subject, path));
    } else if (entry.isFile()) {
      if ((await lstat(join(root, path))).nlink !== 1) {
        throw new Error(`${subject} member '${path}' is a hard link`);
      }
      result.push(path);
    } else {
      throw new Error(`${subject} member '${path}' is not a regular file`);
    }
  }
  return result.sort(compareCodeUnits);
}

function runCapture(command, arguments_, cwd, environment, subject) {
  const result = spawnSync(command, arguments_, {
    cwd,
    encoding: "utf8",
    env: environment,
    maxBuffer: 128 * 1024 * 1024,
  });
  if (result.error !== undefined) throw result.error;
  if (result.signal !== null || result.status !== 0) {
    throw new Error(`${subject} failed: status=${String(result.status)} signal=${String(result.signal)}\n${result.stdout}${result.stderr}`);
  }
  return result.stdout;
}

function tagArguments(profile) {
  return profile.tags.length === 0 ? [] : [`-tags=${profile.tags.join(",")}`];
}

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
