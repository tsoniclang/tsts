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

const { LinkStore } = await import(
  pathToFileURL(join(outputRoot, "modules/github.com/microsoft/!type!script/tsc/internal/core/linkstore.js")).href
);
const { GoMap } = await import(pathToFileURL(join(runtimeRoot, "map.js")).href);
const arena = Arena.$fromStorage({ data: RuntimeSlice.make(0, 2, 0) });
const arenaPointer = location(arena);
const initialData = Arena.$storageOf(arena).data;
let forbiddenCapabilityCalls = 0;

const forbidden = () => {
  forbiddenCapabilityCalls += 1;
  throw new Error("independent arena allocation used a backing-storage capability");
};

function allocateFrom(receiver) {
  const allocated = arenaNew(
    receiver,
    forbidden,
    forbidden,
    forbidden,
    forbidden,
    forbidden,
    forbidden,
    forbidden,
    () => ({ count: 0 }),
  );
  assert.notEqual(allocated, undefined);
  return allocated;
}

const nativeNilMessages = await nativeCoreNilMessages(repositoryRoot);
assert.equal(
  goRuntimePanicPayload(() => allocateFrom(undefined)),
  nativeNilMessages.arena,
);
assert.equal(
  goRuntimePanicPayload(() => linkStoreGet(undefined)),
  nativeNilMessages.linkStore,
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

const store = LinkStore.$fromStorage({ entries: GoMap.nil(undefined), arena: Arena.$storageOf(arena) });
const storePointer = location(store);
let maps = 0;
function lookup(key) {
  return linkStoreGet(
    storePointer, forbidden, forbidden, forbidden, forbidden, forbidden, forbidden,
    zero => { maps += 1; return GoMap.make(zero, 0, []); },
    forbidden, () => ({ count: 0 }), key,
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

assert.equal(Arena.$storageOf(arena).data, initialData);
assert.equal(initialData.length, 0);
assert.equal(forbiddenCapabilityCalls, 0);

console.log("core hotpaths: independent arena allocation verified");

function goRuntimePanicPayload(action) {
  try {
    action();
  } catch (failure) {
    assert.ok(failure instanceof GoPanic);
    assert.ok(failure.value instanceof GoRuntimePanicValue);
    return failure.value.Error().text();
  }
  assert.fail("nil Arena receiver did not panic");
}

async function nativeCoreNilMessages(rootArgument) {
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
  if (arenaMatch === null || linkStoreMatch === null) {
    throw new Error("native core nil-receiver differential produced no runtime panic value");
  }
  await removeSuccessfulScratchTree(root, scratch);
  return {
    arena: arenaMatch[1],
    linkStore: linkStoreMatch[1],
  };
}
