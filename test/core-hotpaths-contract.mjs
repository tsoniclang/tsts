import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { removeSuccessfulScratchTree } from "../scripts/scratch-lifecycle.mjs";

const [repositoryRoot] = process.argv.slice(2);
if (repositoryRoot === undefined) {
  throw new Error("repository root is required");
}

const outputRoot = join(repositoryRoot, ".temp", "target", "out");
const runtimeRoot = join(outputRoot, "node_modules", "@gotots", "runtime");
const { arenaNew, linkStoreGet } = await import(
  pathToFileURL(
    join(outputRoot, "implementations", "tsts", "core-hotpaths.js"),
  ).href
);
const { Arena } = await import(
  pathToFileURL(
    join(
      outputRoot,
      "modules",
      "github.com",
      "microsoft",
      "!type!script",
      "tsc",
      "internal",
      "core",
      "arena.js",
    ),
  ).href
);
const { RuntimeSlice } = await import(
  pathToFileURL(join(runtimeRoot, "slice.js")).href
);
const { GoPanic, GoRuntimePanicValue } = await import(
  pathToFileURL(join(runtimeRoot, "panic.js")).href
);
const { location, sameLocation } = await import(
  pathToFileURL(
    join(
      outputRoot,
      "node_modules",
      "@tsonic",
      "typescript-runtime",
      "dist",
      "location.js",
    ),
  ).href
);

const { LinkStore, PagedLinkStore } = await import(
  pathToFileURL(join(outputRoot, "modules/github.com/microsoft/!type!script/tsc/internal/core/linkstore.js")).href
);
const { GoMap } = await import(pathToFileURL(join(runtimeRoot, "map.js")).href);
const firstSlice = location(RuntimeSlice.nil());
const secondSlice = location(RuntimeSlice.nil());
assert.equal(firstSlice.value === secondSlice.value, true);
assert.equal(Object.isFrozen(firstSlice.value), true);
assert.equal(sameLocation(firstSlice, secondSlice), false);
assert.equal(firstSlice.value.$data(() => assert.fail("nil data must not allocate")), undefined);
assert.equal(firstSlice.value.slice(0, 0, null).isNil(), true);
assert.throws(() => firstSlice.value.address(0), GoPanic);
assert.throws(() => firstSlice.value.set(0, 1), GoPanic);
assert.throws(() => firstSlice.value.get(0), GoPanic);
const empty = RuntimeSlice.make(0, 0, 0);
assert.equal(empty.isNil(), false);
assert.notEqual(empty.$data(() => 0), undefined);
firstSlice.value = firstSlice.value.appendOne(0, 3);
assert.equal(secondSlice.value.isNil(), true);
secondSlice.value = secondSlice.value.append(0, [4]);
firstSlice.value.address(0).value = 5;
assert.equal(firstSlice.value.get(0), 5);
assert.equal(secondSlice.value.get(0), 4);
assert.equal(RuntimeSlice.nil().length, 0);

const arena = new Arena(RuntimeSlice.make(0, 2, 0));
const arenaPointer = location(arena);
const initialData = arena.data;
assert.equal(Arena.New$kernel, arenaNew);
assert.equal(LinkStore.Get$kernel, linkStoreGet);
assert.equal(Object.hasOwn(PagedLinkStore, "Get$kernel"), false);
assert.equal(Object.hasOwn(PagedLinkStore, "TryGet"), false);
assert.deepEqual([arenaNew.length, linkStoreGet.length], [2, 4]);

function allocateFrom(receiver) {
  const allocated = Arena.New$kernel(receiver, () => ({ count: 0 }));
  assert.notEqual(allocated, undefined);
  return allocated;
}

const native = await nativeCoreContract(repositoryRoot);
assert.equal(
  goRuntimePanicPayload(() => allocateFrom(undefined)),
  native.arena,
);
assert.equal(
  goRuntimePanicPayload(() => linkStoreGet(undefined)),
  native.linkStore,
);

function allocate() {
  return allocateFrom(arenaPointer);
}

const first = allocate();
const firstAlias = first;
assert.deepEqual(first.value, { count: 0 });
first.value.count = 11;
assert.equal(firstAlias.value.count, 11);
assert.equal(sameLocation(first, firstAlias), true);

const second = allocate();
assert.equal(sameLocation(first, second), false);
assert.deepEqual(second.value, { count: 0 });
second.value.count = 13;
assert.equal(first.value.count, 11);

const store = new LinkStore(GoMap.nil(undefined), arena);
const storePointer = location(store);
let maps = 0;
function lookup(key) {
  return LinkStore.Get$kernel(
    storePointer,
    zero => { maps += 1; return GoMap.make(zero, 0, []); },
    () => ({ count: 0 }), key,
  );
}
const entry = lookup(4);
assert.equal(entry.value.count, 0);
entry.value.count = 12;
assert.equal(sameLocation(entry, lookup(4)), true);
assert.equal(lookup(4).value.count, 12);
assert.equal(sameLocation(entry, lookup(5)), false);
assert.equal(lookup(5).value.count, 0);
assert.equal(maps, 1);

const internal = "modules/github.com/microsoft/!type!script/tsc/internal";
const moduleAt = path => import(pathToFileURL(join(outputRoot, path)).href);
const ast = await moduleAt("packages/github.com/microsoft/!type!script/tsc/internal/ast/package.js");
ast.$initialize();
const { Node } = await moduleAt(internal + "/ast/ast.js");
const { Symbol: AstSymbol } = await moduleAt(internal + "/ast/symbol.js");
const { Uint64 } = await moduleAt("node_modules/@gotots/gostdlib/dist/src/sync/atomic.js");
const { nodeLinkStore, symbolLinkStore } = await moduleAt(internal + "/checker/links.js");
const bindings = await moduleAt("implementations/tsts/checker-links.js");
for (const [name, Store, Key] of [
  ["Node", nodeLinkStore, Node],
  ["Symbol", symbolLinkStore, AstSymbol],
]) {
  assert.equal(Store.Get$kernel, bindings[`get${name}Link`]);
  assert.equal(Store.TryGet, bindings[`tryGet${name}Link`]);
  assert.equal(Store.Has, bindings[`has${name}Link`]);
  assert.deepEqual([Store.Get$kernel.length, Store.TryGet.length, Store.Has.length], [3, 2, 2]);
  checkLinks(Store, Key);
}

function checkLinks(Store, Key) {
  const start = 0x1_0000_0000_0000n;
  const end = start + 0x100_0000n;
  const create = () => Store.$zero(() => GoMap.nil(undefined));
  function header(id) {
    const key = Key.$zero();
    if (id !== undefined) assert.equal(Uint64.CompareAndSwap(key.id, 0n, id), true);
    return location(key);
  }

  for (const miss of [Store.TryGet, Store.Has]) {
    const fresh = location(create());
    const key = header();
    assert.equal(miss(fresh, key), miss === Store.Has ? false : undefined);
    const id = Uint64.Load(key.value.id);
    assert.equal(id >= start && id < end, true);
    assert.equal(fresh.value.pages.pages.isNil(), true);
    assert.equal(fresh.value.links.entries.isNil(), true);
    assert.equal(Store.Has(fresh, key), false);
    const pointer = Store.Get$kernel(fresh, () => undefined, key);
    assert.notEqual(pointer, undefined);
    assert.equal(pointer.value, undefined);
    assert.equal(Store.Has(fresh, key), true);
    assert.equal(sameLocation(Store.TryGet(fresh, header(id)), pointer), true);
    assert.equal(Uint64.Load(key.value.id), id);
    assert.equal(fresh.value.gen.nextId, 1n + id - start);
    const next = header();
    assert.equal(Store.TryGet(fresh, next), undefined);
    assert.equal(Uint64.Load(next.value.id), id + 1n);
    assert.equal(Store.TryGet(location(create()), key), undefined);
  }

  let allocations = 0;
  function getPageLink(receiver, offset) {
    return Store.Get$kernel(receiver, () => { allocations++; return 0; }, header(start + offset));
  }
  function peekPageLink(receiver, offset) {
    return Store.TryGet(receiver, header(start + offset));
  }

  const paged = location(create());
  const storage = paged.value.pages;
  const unissued = header();
  for (const [action, message] of [
    [(store, key) => Store.Get$kernel(store, () => 0, key), native.pagedGet],
    [Store.TryGet, native.pagedTryGet],
    [Store.Has, native.pagedTryGet],
  ]) {
    assert.equal(goRuntimePanicPayload(() => action(undefined, unissued)), message);
    assert.equal(Uint64.Load(unissued.value.id), 0n);
    assert.equal(goRuntimePanicPayload(() => action(paged, undefined)), message);
  }
  assert.equal(peekPageLink(paged, 0n), undefined);
  assert.equal(storage.pages.isNil(), true);
  const keys = [0n, 255n, 256n, 1024n, 0xffffffn, 256n, 0n];
  const trace = [];
  for (const key of keys) {
    const prior = peekPageLink(paged, key);
    const pointer = getPageLink(paged, key);
    trace.push(pointer.value);
    if (prior !== undefined) assert.equal(sameLocation(prior, pointer), true);
    pointer.value = trace.length;
    assert.equal(sameLocation(peekPageLink(paged, key), pointer), true);
  }
  assert.deepEqual(trace, native.trace);
  assert.equal(allocations, 5);
  const pages = storage.pages;
  const wide = [1n, start - 1n, end, start + (1n << 32n), (1n << 64n) - 2n, (1n << 64n) - 1n];
  for (const id of [start + 1n, start + 512n, ...wide]) {
    assert.equal(Store.TryGet(paged, header(id)), undefined);
    assert.equal(Store.Has(paged, header(id)), false);
  }
  assert.equal(storage.pages === pages, true);
  assert.equal(pages.get(2), undefined);
  assert.equal(storage.arena.data.isNil(), true);
  assert.equal(paged.value.links.entries.isNil(), true);
  for (const id of wide) {
    const slot = Store.Get$kernel(paged, () => undefined, header(id));
    assert.equal(slot.value, undefined);
    assert.equal(Store.Has(paged, header(id)), true);
    slot.value = id;
  }
  const alias = location(Store.$copy(paged.value));
  for (const id of wide) {
    const slot = Store.Get$kernel(alias, () => assert.fail("allocated twice"), header(id));
    assert.equal(sameLocation(slot, Store.TryGet(paged, header(id))), true);
    assert.equal(slot.value, id);
  }
  assert.equal(paged.value.links.entries.length(), wide.length);
  assert.equal(storage.pages === pages, true);
  assert.equal(paged.value.gen.nextId, 0n);

  const original = location(create());
  const reserved = original.value.pages;
  reserved.pages = RuntimeSlice.make(1, 3, undefined);
  const copied = location(Store.$copy(original.value));
  const shared = getPageLink(original, 256n);
  assert.equal(peekPageLink(copied, 256n), undefined);
  assert.equal(sameLocation(shared, getPageLink(copied, 256n)), true);
  const indirect = getPageLink(original, 512n);
  getPageLink(copied, 1024n);
  assert.equal(sameLocation(indirect, peekPageLink(copied, 512n)), true);
  assert.equal(reserved.pages.length, 3);
  assert.equal(peekPageLink(original, 1024n), undefined);
  assert.equal(allocations, 8);
}

assert.equal(arena.data, initialData);
assert.equal(initialData.length, 0);

console.log("core hotpaths: independent allocation and paged link identity verified");

function goRuntimePanicPayload(action) {
  try {
    action();
  } catch (failure) {
    assert.ok(failure instanceof GoPanic);
    assert.ok(failure.value instanceof GoRuntimePanicValue);
    return failure.value.Error().text();
  }
  assert.fail("nil receiver did not panic");
}

async function nativeCoreContract(rootArgument) {
  const root = resolve(rootArgument);
  const scratch = join(root, ".temp", `core-hotpaths-native-${process.pid}`);
  const source = join(scratch, "arena_nil_contract_test.go");
  const selectedCore = join(
    root,
    "vendor",
    "typescript-go",
    "tsc",
    "internal",
    "core",
  );
  await mkdir(scratch, { recursive: true });
  await Promise.all(
    ["arena.go", "linkstore.go"].map(async (fileName) =>
      writeFile(
        join(scratch, fileName),
        await readFile(join(selectedCore, fileName)),
      )
    ),
  );
  await writeFile(source, `package core

import (
  "fmt"
  "testing"
)

func panicMessage(action func()) (message string) {
  defer func() {
    failure := recover()
    if failure == nil {
      return
    }
    message = fmt.Sprint(failure)
  }()
  action()
  return
}

func TestTSTSCoreNilReceiverContract(t *testing.T) {
  var arena *Arena[int]
  arenaMessage := panicMessage(func() { arena.New() })
  if arenaMessage == "" {
    t.Fatal("nil Arena receiver did not panic")
  }
  var store *LinkStore[int, int]
  storeMessage := panicMessage(func() { store.Get(1) })
  if storeMessage == "" {
    t.Fatal("nil LinkStore receiver did not panic")
  }
  var paged *PagedLinkStore[int]
  fmt.Printf("TSTS_PAGED_GET=%s\\n", panicMessage(func() { paged.Get(0) }))
  fmt.Printf("TSTS_PAGED_TRY=%s\\n", panicMessage(func() { paged.TryGet(0) }))
  paged = new(PagedLinkStore[int])
  var trace []int
  for _, key := range []uint64{0, 255, 256, 1024, 0xffffff, 256, 0} {
    prior := paged.TryGet(key)
    ptr := paged.Get(key)
    if prior != nil && prior != ptr || ptr != paged.TryGet(key) {
      t.Fatal("unstable paged link identity")
    }
    trace = append(trace, *ptr)
    *ptr = len(trace)
  }
  fmt.Printf("TSTS_TRACE=%v\\n", trace)
  fmt.Printf("TSTS_ARENA_NIL=%s\\n", arenaMessage)
  fmt.Printf("TSTS_LINKSTORE_NIL=%s\\n", storeMessage)
}
`, "utf8");
  const result = spawnSync(
    "go",
    [
      "test",
      "-run=^TestTSTSCoreNilReceiverContract$",
      "-count=1",
      "-v",
      "arena.go",
      "linkstore.go",
      "arena_nil_contract_test.go",
    ],
    {
      cwd: scratch,
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
    },
  );
  if (result.error !== undefined) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(
      `native Arena nil-receiver differential failed\n${result.stdout}${result.stderr}`,
    );
  }
  const arenaMatch = /^TSTS_ARENA_NIL=runtime error: (.+)$/mu.exec(result.stdout);
  const linkStoreMatch = /^TSTS_LINKSTORE_NIL=runtime error: (.+)$/mu.exec(
    result.stdout,
  );
  const pagedGet = /^TSTS_PAGED_GET=runtime error: (.+)$/mu.exec(result.stdout);
  const pagedTryGet = /^TSTS_PAGED_TRY=runtime error: (.+)$/mu.exec(result.stdout);
  const trace = /^TSTS_TRACE=\[([\d ]+)\]$/mu.exec(result.stdout);
  if (!arenaMatch || !linkStoreMatch || !pagedGet || !pagedTryGet || !trace) {
    throw new Error("native core differential missing a panic or link trace");
  }
  await removeSuccessfulScratchTree(root, scratch);
  return {
    arena: arenaMatch[1],
    linkStore: linkStoreMatch[1],
    pagedGet: pagedGet[1],
    pagedTryGet: pagedTryGet[1],
    trace: trace[1].split(" ").map(Number),
  };
}
