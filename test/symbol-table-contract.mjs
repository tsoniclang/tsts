import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { removeSuccessfulScratchTree } from "../scripts/scratch-lifecycle.mjs";

const root = resolve(process.argv[2]);
const output = join(root, ".temp/target/out");
const { GoString } = await import(pathToFileURL(join(output, "node_modules/@gotots/runtime/string-value.js")).href);
const { GoPanic, GoRuntimePanicValue } = await import(pathToFileURL(join(output, "node_modules/@gotots/runtime/panic.js")).href);
const { SymbolMap, Symbol: AstSymbol, SymbolWithData, NewSymbol, NewSymbolTableWithCapacity } = await import(
  pathToFileURL(join(output, "modules/github.com/microsoft/!type!script/tsc/internal/ast/symbol.js")).href
);
const { location, propertyLocation, sameLocation } = await import(pathToFileURL(
  join(output, "node_modules/@tsonic/typescript-runtime/dist/location.js"),
).href);

const { $initialize } = await import(
  pathToFileURL(join(output, "packages/github.com/microsoft/!type!script/tsc/internal/ast/package.js")).href
);
$initialize();

const checkerModule = join(output, "modules/github.com/microsoft/!type!script/tsc/internal/checker");
const { Checker } = await import(pathToFileURL(join(checkerModule, "checker.js")).href);
const {
  LazyState, StructuredType, Type, TypeBase,
  ObjectFlagsAnonymous, ObjectFlagsClass, ObjectFlagsInterface, ObjectFlagsMapped,
  ObjectFlagsReference, ObjectFlagsTuple,
} = await import(pathToFileURL(join(checkerModule, "types.js")).href);
const { NodeFactory } = await import(pathToFileURL(join(checkerModule, "../ast/ast_generated.js")).href);
const { NodeDefault } = await import(pathToFileURL(join(checkerModule, "../ast/ast.js")).href);
const identifier = NodeFactory.NewIdentifier(location(NodeFactory.$zero()), GoString.fromText("name"));
const typeHeader = TypeBase.$zeroStorage();
const typeAddress = TypeBase.AsType(location(typeHeader));
const embedded = NewSymbol();
const data = embedded.value.data;
const peer = NewSymbol();
AstSymbol.SetSymbolData(peer, embedded);
AstSymbol.SetName(embedded, GoString.fromText("shared"));
assert.equal(AstSymbol.Name(peer).text(), "shared");
assert.equal(sameLocation(data, peer.value.data), true);
assert.equal(sameLocation(peer, embedded), false);
for (const [address, name, record, key] of [
  [identifier, "Node", NodeDefault, "Flags"],
  [typeAddress, "Type", TypeBase, "flags"],
  [embedded, "s", SymbolWithData, "flags"],
  [data, "d", SymbolWithData, "parent"],
]) {
  assert.equal(Object.isFrozen(address), true);
  const owner = address.storageIdentity;
  const original = owner[name];
  const live = propertyLocation(owner, name);
  assert.equal(sameLocation(address, live), true);
  const incoming = record.$zeroStorage();
  const written = name === "d" ? peer : 17;
  incoming[name][key] = written;
  record.$assign(owner, incoming);
  assert.equal(address.value === original && live.value === original, true);
  assert.equal(address.value[key] === written, true);
  assert.throws(() => { address.value = incoming[name]; }, TypeError);
}
assert.equal(AstSymbol.Parent(peer) === peer, true);
assert.equal(embedded.value.data, undefined);
assert.equal(sameLocation(SymbolWithData.Initialize(location(embedded.storageIdentity)), embedded), true);
assert.equal(sameLocation(data, embedded.value.data), true);
const checker = location(Checker.$zero());
const reference = ObjectFlagsReference;
for (const flags of [
  reference, ObjectFlagsClass, ObjectFlagsInterface,
  reference | ObjectFlagsTuple,
]) {
  const type = Checker.newObjectType(checker, flags, undefined);
  const receiver = Type.AsStructuredType(type);
  const constrained = Type.AsConstrainedType(type);
  const owner = Type.AsTypeReference(type);
  assert.equal(StructuredType.getLazyState(receiver), undefined);
  for (let index = 0; index < 2; index++) {
    const state = location(LazyState.$zero());
    owner.value.lazy = state;
    assert.equal(StructuredType.getLazyState(receiver) === state, true);
    assert.equal(Type.AsTypeReference(type) === owner, true);
    assert.equal(Type.AsStructuredType(type) === receiver, true);
    assert.equal(Type.AsConstrainedType(type) === constrained, true);
  }
}
const ordinary = Checker.newObjectType(checker, ObjectFlagsAnonymous, undefined);
const ordinaryReceiver = Type.AsStructuredType(ordinary);
assert.equal(StructuredType.getLazyState(ordinaryReceiver), undefined);
const mapped = Checker.newObjectType(checker, ObjectFlagsMapped, undefined);
const mappedReceiver = Type.AsStructuredType(mapped);
ordinary.value.objectFlags = reference;
mapped.value.objectFlags = reference;
for (const receiver of [ordinaryReceiver, mappedReceiver, undefined]) {
  assert.throws(() => StructuredType.getLazyState(receiver), failure =>
    failure instanceof GoPanic && failure.value instanceof GoRuntimePanicValue &&
    failure.value.message === "invalid memory address or nil pointer dereference"
  );
}

const names = ["", "\xfeindex", "\xffindex", "\xef\xbf\xbdindex", "__proto__", "a\x00b", "\xc3\xa9", "e\xcc\x81"];
for (let index = 0; index < 36; index++) names.push("key" + index);
const keys = names.map(name => GoString.fromText(":" + name).slice(1));
const symbols = keys.map(key => {
  const symbol = NewSymbol();
  AstSymbol.SetName(symbol, key);
  return symbol;
});
const rows = [];
function snapshot(table) {
  const entries = [];
  for (let index = 0; index < SymbolMap.Len(table); index++) {
    const key = SymbolMap.KeyAt(table, index);
    const symbol = SymbolMap.SymbolAt(table, index);
    const [found, present] = SymbolMap.Lookup(table, GoString.fromText(key.text()));
    assert.equal(present, true);
    assert.equal(sameLocation(found, symbol), true);
    assert.equal(sameLocation(SymbolMap.Get(table, key), symbol), true);
    assert.equal(SymbolMap.Find(table, key), index);
    entries.push([names.indexOf(key.text()), symbols.findIndex(item => sameLocation(item, symbol))]);
  }
  let visited = 0;
  SymbolMap.All(table).value((key, symbol) => {
    assert.equal(key.text(), names[entries[visited][0]]);
    assert.equal(sameLocation(symbol, symbols[entries[visited][1]]), true);
    visited++;
    return true;
  });
  assert.equal(visited, entries.length);
  if (entries.length > 0) {
    let early = 0;
    SymbolMap.All(table).value(() => {
      early++;
      return false;
    });
    assert.equal(early, 1);
  }
  rows.push({ Entries: entries, Positions: keys.map(key => SymbolMap.Find(table, key)) });
}

snapshot(undefined);
assert.equal(SymbolMap.Clone(undefined), undefined);
SymbolMap.Clear(undefined);
SymbolMap.Delete(undefined, keys[0]);
for (const capacity of [0, 80]) {
  const table = NewSymbolTableWithCapacity(capacity);
  assert.equal(table.value.index.sourceLength(), 0);
  assert.equal(table.value.positions, undefined);
  snapshot(table);
  for (const [index, key] of keys.entries()) {
    assert.equal(SymbolMap.AddIfAbsent(table, key, symbols[index]), true);
    assert.equal(SymbolMap.AddIfAbsent(table, key, symbols[0]), false);
    if ([1, 15, 16, 17, keys.length].includes(index + 1)) snapshot(table);
  }
  assert.equal(table.value.index.sourceLength(), 0, "native table still allocated Go hash slots");
  assert.equal(table.value.positions.size, keys.length);
  const clone = SymbolMap.Clone(table);
  SymbolMap.Set(table, keys[1], symbols[2]);
  SymbolMap.Set(table, keys[3], symbols[2]);
  snapshot(table);
  SymbolMap.Delete(table, keys[0]);
  SymbolMap.Delete(table, keys[16]);
  SymbolMap.Delete(table, keys[0]);
  SymbolMap.Delete(table, keys.at(-1));
  SymbolMap.Set(table, keys[0], symbols[2]);
  snapshot(table);
  snapshot(clone);
  SymbolMap.Clear(clone);
  snapshot(clone);
  snapshot(table);
  SymbolMap.Set(clone, keys[1], symbols[4]);
  snapshot(clone);
  SymbolMap.Clear(table);
  snapshot(table);
}
const scratch = join(root, ".temp", "symbol-table-" + process.pid);
await mkdir(scratch);
const source = join(root, "vendor/typescript-go/tsc");
const fixture = join(root, "test/fixtures/symbol-table.go");
const overlay = join(scratch, "overlay.json");
await writeFile(overlay, JSON.stringify({
  Replace: { [join(source, "cmd/tsts-symbols/main.go")]: fixture },
}));
const result = spawnSync("go", ["run", "-overlay=" + overlay, "./cmd/tsts-symbols"], {
  cwd: source, encoding: "utf8",
});
assert.equal(result.status, 0, result.stderr);
assert.deepEqual(rows, JSON.parse(result.stdout));
await removeSuccessfulScratchTree(root, scratch);
console.log(`symbol table: ${rows.length} ordered snapshots match native; byte keys, aliases, iteration and mutation verified`);
