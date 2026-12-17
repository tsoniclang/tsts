import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  writeFile,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";

import {
  bundleExecutable,
  executableBundleManifestName,
  verifyExecutableBundle,
} from "../scripts/executable-bundle.mjs";
import { removeSuccessfulScratchTree } from "../scripts/scratch-lifecycle.mjs";
import { linkSliceRuntime, scopeExecutable } from "../scripts/executable-scope.mjs";
import { sealTargetManifest } from "../scripts/target-manifest.mjs";

const repositoryRoot = resolve(".");
const scratchRoot = resolve(".temp", "executable-bundle-tests");
const esbuild = resolve("node_modules", "esbuild", "bin", "esbuild");
const executableScope = resolve("scripts", "executable-scope.mjs");

const sliceModule = `
export class RuntimeSlice {
  backing;
  offset;
  length;
  capacity;
  constructor(backing, offset, length, capacity) {
    this.backing = backing;
    this.offset = offset;
    this.length = length;
    this.capacity = capacity;
  }
  static nil() { return new RuntimeSlice(null, 0, 0, 0); }
  static make() { return new RuntimeSlice([], 0, 0, 0); }
}
export class Window extends RuntimeSlice {}
`;

test("only the executable's immutable nil descriptor shares storage", async () => {
  const linked = linkSliceRuntime(sliceModule);
  const { RuntimeSlice, Window } = await import("data:text/javascript," + encodeURIComponent(linked));
  const first = RuntimeSlice.nil();
  assert.equal(Object.isFrozen(first), true);
  assert.equal(first, RuntimeSlice.nil());
  assert.equal(first, Window.nil());
  assert.equal(first.backing, null);
  assert.notEqual(RuntimeSlice.make(), RuntimeSlice.make());
  assert.throws(() => { first.length = 1; }, TypeError);
});

test("slice linking refuses changed storage, initialization and nil semantics", () => {
  for (const [before, after] of [
    ["export class RuntimeSlice", "class RuntimeSlice"],
    ["this.offset = offset;", "this.offset = length;"],
    ["this.capacity = capacity;", "this.capacity = capacity; register(this);"],
    ["backing;", "backing = read();"],
    ["null, 0", "[], 0"],
    ["null, 0, 0, 0", "null, 0, 0, 1"],
    ["static nil()", "static nil(type)"],
    ["static nil()", "static nil() { return null; } static nil()"],
  ]) {
    assert.throws(() => linkSliceRuntime(sliceModule.replace(before, after)), /slice descriptor/u, after);
  }
});

test("single-esm assembly is deterministic and preserves module initialization", async () => {
  const first = await createFixture("deterministic-a-");
  const second = await createFixture("deterministic-b-");
  try {
    const firstManifest = await bundle(first);
    const secondManifest = await bundle(second);
    const firstBytes = await readFile(join(first.targetRoot, "out", "tsts.mjs"));
    const secondBytes = await readFile(join(second.targetRoot, "out", "tsts.mjs"));

    assert.deepEqual(secondBytes, firstBytes);
    assert.doesNotMatch(
      firstBytes.toString("utf8"),
      /DeliberatelyLongInternalClassName/u,
    );
    assert.deepEqual(secondManifest, firstManifest);
    assert.equal(firstManifest.inputs.some((input) => input.path === "unused.js"), false);
    assert.deepEqual(firstManifest.externalImports, ["node:path"]);
    assert.equal(firstManifest.schemaVersion, 2);
    assert.equal(firstManifest.bundler.scopeDigest, await fileDigest(executableScope));
    const executed = await import(
      `${pathToFileURL(join(first.targetRoot, "out", "tsts.mjs")).href}?first`
    );
    assert.deepEqual(executed.result, ["a", "b", "value.txt"]);
  } finally {
    await removeSuccessfulScratchTree(repositoryRoot, first.root);
    await removeSuccessfulScratchTree(repositoryRoot, second.root);
  }
});

test("executable entry preserves awaited effects, grouped chains and live output variables", async () => {
  const fixture = await createFixture("execution-");
  const output = join(fixture.targetRoot, "out");
  try {
    await writeFile(join(output, "runner.js"), `
      import { basename } from "node:path";
      import { order } from "./state.js";
      order.push("before");
      const first = await Promise.resolve("ready");
      export let result = [first, basename(import.meta.url), ...order];
      export const update = value => { result = value; }, read = value => (value?.text).length;
      export const direct = value => value?.text.length;
    `);
    await bundle(fixture);
    const entry = await import(pathToFileURL(join(output, "tsts.mjs")).href);
    assert.deepEqual(entry.result, ["ready", "tsts.mjs", "before"]);
    entry.update("changed");
    assert.equal(entry.result, "changed");
    assert.equal(entry.read({ text: "exact" }), 5);
    assert.throws(() => entry.read(null), TypeError);
    assert.equal(entry.direct(null), undefined);
  } finally {
    await removeSuccessfulScratchTree(repositoryRoot, fixture.root);
  }
});

test("a worker reenters the scoped module and observes the completion of its top-level await", async () => {
  const fixture = await createFixture("worker-");
  const output = join(fixture.targetRoot, "out");
  try {
    await writeFile(join(output, "runner.js"), `
      import { isMainThread, parentPort, Worker } from "node:worker_threads";
      export let result;
      if (isMainThread) {
        const worker = new Worker(new URL(import.meta.url));
        result = await new Promise((resolve, reject) => {
          worker.once("message", resolve);
          worker.once("error", reject);
        });
      } else {
        parentPort.postMessage(await Promise.resolve("worker ready"));
      }
    `);
    await bundle(fixture);
    const entry = await import(pathToFileURL(join(output, "tsts.mjs")).href);
    assert.equal(entry.result, "worker ready");
  } finally {
    await removeSuccessfulScratchTree(repositoryRoot, fixture.root);
  }
});

test("closed compiler records initialize each data property once and keep its descriptor", async () => {
  const source = `
    var Cell = class {
      owner;
      key;
      data;
      constructor(data) {
        this.owner = this;
        this.key = void 0;
        this.data = data;
      }
      get value() { return this.data; }
      set value(next) { this.data = next; }
    };
    var first = new Cell(4), second = new Cell(9);
    first.value += 1;
    var result = [first, second];
    export { result };
  `;
  const linked = scopeExecutable(source);
  assert.doesNotMatch(linked, /^\s*(owner|key|data);$/mu);
  const { result: [first, second] } = await import(`data:text/javascript,${encodeURIComponent(linked)}`);
  assert.equal(first.owner, first);
  assert.equal(second.owner, second);
  assert.equal(first.value, 5);
  assert.equal(second.value, 9);
  assert.deepEqual(Object.keys(first), ["owner", "key", "data"]);
  for (const key of Object.keys(first)) {
    assert.deepEqual(Object.getOwnPropertyDescriptor(first, key), {
      value: first[key], writable: true, enumerable: true, configurable: true,
    });
  }
});

test("private records keep eager static instances and inherited data independent", async () => {
  const linked = scopeExecutable(`
    var Row = class Record {
      start;
      count;
      static empty = new Record(0, 0);
      constructor(start, count) { this.start = start; this.count = count; }
    };
    var View = class extends Row {
      get end() { return this.start + this.count; }
    };
    var view = new View(2, 3);
    var result = [view.end, Row.empty.start, Row.empty === new Row(0, 0)];
    export { result };
  `);
  assert.doesNotMatch(linked, /^\s*(start|count);$/mu);
  const { result } = await import(`data:text/javascript,${encodeURIComponent(linked)}`);
  assert.deepEqual(result, [5, 0, false]);
});

test("constructor assignment is not a field definition through a setter or an observable prefix", async () => {
  const source = `
    var hits = 0;
    var Base = class { data; constructor(data) { this.data = data; } };
    var Child = class extends Base { set data(next) { hits++; } };
    var Direct = class {
      data;
      set data(next) { hits++; }
      constructor(data) { this.data = data; }
    };
    var Early = class {
      first;
      data;
      constructor(data) { this.first = Object.hasOwn(this, "data"); this.data = data; }
    };
    var result = [new Child(1).data, new Direct(2).data, new Early(3).first, hits];
    export { result };
  `;
  const linked = scopeExecutable(source);
  const { result } = await import(`data:text/javascript,${encodeURIComponent(linked)}`);
  assert.deepEqual(result, [1, 2, true, 0]);
});

test("a derived accessor can intercept a field even through an indirect base", async () => {
  const source = `
    var hits = 0;
    var Base = class {
      item;
      static reveal() { return this; }
      constructor(item) { this.item = item; }
    };
    var Child = Base.reveal();
    var Derived = class extends Child { set item(value) { hits++; } };
    var result = [new Derived(9).item, hits];
    export { result };
  `;
  const linked = scopeExecutable(source);
  const { result } = await import(`data:text/javascript,${encodeURIComponent(linked)}`);
  assert.deepEqual(result, [9, 0]);
});

test("a constructor must neither escape nor depend on a changed prototype", () => {
  const record = "var Cell = class { item; constructor(item) { this.item = item; } };";
  const hazards = [
    "var Alias = Cell; class Child extends Alias { set item(value) {} } new Child(1);",
    "var result = Cell; export { result };",
    "class Child { set item(value) {} } Reflect.construct(Cell, [1], Child);",
    'Object.defineProperty(Cell.prototype, "item", { set(value) {} }); new Cell(1);',
    "Object.setPrototypeOf(Cell.prototype, { set item(value) {} }); new Cell(1);",
  ];
  for (const hazard of hazards) {
    assert.match(scopeExecutable(record + hazard), /^\s*item;$/mu);
  }
});

test("field initializers, effects, duplicates and declaration order cannot be elided", () => {
  for (const body of [
    "item; item; constructor(item) { this.item = item; this.item = item; }",
    "item = effect(); constructor(item) { this.item = item; }",
    "item; constructor(item) { this.item = observe(this); }",
    "item; other; constructor(item) { this.other = item; this.item = item; }",
    "item; constructor(item) { this.item = this.item; }",
    "item; constructor(item) { this.item = item; } static { register(this); }",
    "item; constructor(item) { this.item = item; } get [name]() { return 0; }",
    "item; constructor(item) { this.item = item; } __proto__;",
  ]) {
    assert.match(scopeExecutable("var Cell = class { " + body + " }; new Cell(1);"), /^\s*item( = effect\(\))?;$/mu);
  }
});

test("only context-independent object callbacks become concise methods", async () => {
  const source = `
    class Base { get value() { return this.label; } }
    class Factory extends Base {
      make(first) {
        return {
          label: "callback",
          plain: (left, right = 2) => ({ sum: left + right, first }),
          block: value => { return value?.nested; },
          task: async value => await value,
          nested: () => () => this.label,
          param: (key = this.label) => key,
          outer: () => arguments[0],
          parent: () => super.value,
          direct: () => eval("this.label"),
          ["computed"]: () => first,
          __proto__: () => first,
        };
      }
    }
    function Construct() { this.test = { target: () => new.target }; }
    var factory = new Factory();
    factory.label = "owner";
    var make = () => factory.make(7), built = new Construct(), ctor = Construct;
    export { make, built, ctor };
  `;
  const linked = scopeExecutable(source);
  assert.match(linked, /plain\(left, right = 2\) \{/u);
  assert.match(linked, /block\(value\) \{/u);
  assert.match(linked, /async task\(value\) \{/u);
  assert.match(linked, /\["computed"\]: \(\) =>/u);
  const module = await import(`data:text/javascript,${encodeURIComponent(linked)}`);
  const result = module.make();
  assert.notEqual(result.plain, module.make().plain);
  const { plain } = result;
  assert.equal(plain.name, "plain");
  assert.equal(plain.length, 1);
  assert.deepEqual(plain(3), { sum: 5, first: 7 });
  assert.throws(() => new plain(3), TypeError);
  assert.equal(Object.hasOwn(plain, "prototype"), false);
  assert.deepEqual(Object.getOwnPropertyDescriptor(result, "plain"), {
    value: plain, writable: true, enumerable: true, configurable: true,
  });
  assert.equal(result.block(null), undefined);
  assert.equal(await result.task(11), 11);
  assert.equal(result.nested()(), "owner");
  assert.equal(result.param(), "owner");
  assert.equal(result.outer(29), 7);
  assert.equal(result.parent(), "owner");
  assert.equal(result.direct(), "owner");
  assert.equal(Object.getPrototypeOf(result)(), 7);
  assert.equal(module.built.test.target(), module.ctor);
});

test("single-esm assembly records input drift and rejects output mutation", async () => {
  const first = await createFixture("drift-a-");
  const second = await createFixture("drift-b-", { value: "changed" });
  try {
    const firstManifest = await bundle(first);
    const secondManifest = await bundle(second);
    assert.notEqual(secondManifest.output.digest, firstManifest.output.digest);
    assert.notDeepEqual(secondManifest.inputs, firstManifest.inputs);

    const output = join(first.targetRoot, "out", "tsts.mjs");
    await writeFile(output, "export const changed = true;\n", "utf8");
    await assert.rejects(
      verifyExecutableBundle(join(first.targetRoot, "out"), firstManifest),
      /output differs/u,
    );
  } finally {
    await removeSuccessfulScratchTree(repositoryRoot, first.root);
    await removeSuccessfulScratchTree(repositoryRoot, second.root);
  }
});

test("failed assembly leaves the emitted graph untouched", async () => {
  const fixture = await createFixture("failure-", { missingImport: true });
  const evidenceRoot = resolve(".temp", "executable-bundles");
  await mkdir(evidenceRoot, { recursive: true });
  const before = new Set(await readdir(evidenceRoot));
  try {
    await assert.rejects(bundle(fixture), /esbuild failed/u);
    assert.match(
      await readFile(join(fixture.targetRoot, "out", "runner.js"), "utf8"),
      /missing/u,
    );
    const created = (await readdir(evidenceRoot)).filter((name) => !before.has(name));
    assert.equal(created.length, 1);
    await removeSuccessfulScratchTree(repositoryRoot, join(evidenceRoot, created[0]));
  } finally {
    await removeSuccessfulScratchTree(repositoryRoot, fixture.root);
  }
});

async function createFixture(prefix, options = {}) {
  await mkdir(scratchRoot, { recursive: true });
  const root = await mkdtemp(join(scratchRoot, prefix));
  const targetRoot = join(root, "target");
  await mkdir(targetRoot);
  await writeFile(join(targetRoot, "source.ts"), "export {};\n", "utf8");
  await sealTargetManifest(
    targetRoot,
    "1".repeat(64),
    "2".repeat(64),
    "3".repeat(64),
  );
  const outputRoot = join(targetRoot, "out");
  await mkdir(outputRoot);
  await writeFile(
    join(outputRoot, "package.json"),
    '{"private":true,"type":"module"}\n',
    "utf8",
  );
  await writeFile(join(outputRoot, "state.js"), "export const order = [];\n", "utf8");
  await writeFile(
    join(outputRoot, "a.js"),
    `import { order } from "./state.js"; class DeliberatelyLongInternalClassName { value() { return ${JSON.stringify(options.value ?? "value")}; } } order.push("a"); export const value = new DeliberatelyLongInternalClassName().value();\n`,
    "utf8",
  );
  await writeFile(
    join(outputRoot, "b.js"),
    'import { order } from "./state.js"; order.push("b");\n',
    "utf8",
  );
  const imported = options.missingImport ? './missing.js' : './a.js';
  await writeFile(
    join(outputRoot, "runner.js"),
    `import { basename } from "node:path"; import { order } from "./state.js"; import { value } from ${JSON.stringify(imported)}; import "./b.js"; export const result = [...order, basename(value + ".txt")];\n`,
    "utf8",
  );
  await writeFile(join(outputRoot, "unused.js"), "throw new Error('unused');\n", "utf8");
  return Object.freeze({ root, targetRoot });
}

async function fileDigest(path) {
  return createHash("sha256").update(await readFile(path)).digest("hex");
}

async function bundle(fixture) {
  return bundleExecutable({
    repositoryRoot,
    targetRoot: fixture.targetRoot,
    toolchain: Object.freeze({
      digest: "3".repeat(64),
      binaries: Object.freeze({ esbuild, executableScope }),
      manifest: Object.freeze({
        binaries: Object.freeze([
          Object.freeze({ key: "esbuild", digest: await fileDigest(esbuild) }),
          Object.freeze({ key: "executableScope", digest: await fileDigest(executableScope) }),
        ]),
      }),
    }),
    targetProfile: Object.freeze({
      digest: "2".repeat(64),
      assembly: Object.freeze({
        modulePackaging: "single-esm",
        minification: "full",
      }),
    }),
  });
}

test.after(async () => {
  try {
    if ((await readdir(scratchRoot)).length === 0) {
      await removeSuccessfulScratchTree(repositoryRoot, scratchRoot);
    }
  } catch (error) {
    if (error?.code !== "ENOENT") {
      throw error;
    }
  }
});
