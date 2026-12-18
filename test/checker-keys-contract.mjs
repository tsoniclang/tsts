import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { removeSuccessfulScratchTree } from "../scripts/scratch-lifecycle.mjs";

const root = resolve(process.argv[2]);
const output = join(root, ".temp/target/out");
const moduleAt = relative => import(pathToFileURL(join(output, relative)).href);
const internal = "modules/github.com/microsoft/!type!script/tsc/internal";
const { RuntimeSlice } = await moduleAt("node_modules/@gotots/runtime/slice.js");
const { GoPanic } = await moduleAt("node_modules/@gotots/runtime/panic.js");
const { location } = await moduleAt("node_modules/@tsonic/typescript-runtime/dist/location.js");
const { $initialize } = await moduleAt("packages/github.com/microsoft/!type!script/tsc/internal/ast/package.js");
$initialize();
const { NewSymbol } = await moduleAt(internal + "/ast/symbol.js");
const { SymbolIdGenerator, GetSymbolId } = await moduleAt(internal + "/ast/utilities.js");
const { Type, TypeAlias, ObjectFlagsReference } = await moduleAt(internal + "/checker/types.js");
const { IntersectionStateSource, IntersectionStateTarget } = await moduleAt(internal + "/checker/relater.js");
const checkerModule = await moduleAt(internal + "/checker/checker.js");
const { Checker } = checkerModule;
const keys = await moduleAt("implementations/tsts/checker-keys.js");
for (const name of [
  "getTypeListKey", "getTypeInstantiationKey", "getConditionalTypeKey",
  "getIndexedAccessKey", "getRelationKey",
]) {
  assert.equal(typeof keys[name], "function");
  assert.equal(checkerModule[name] === keys[name], true, name + " must bind directly");
}

const rows = [];
function emit({ Hi, Lo }, constrained = false) {
  rows.push(Hi.toString(16).padStart(16, "0") + Lo.toString(16).padStart(16, "0") + " " + constrained);
}

const values = Array.from({ length: 257 }, (_, index) => {
  const record = Type.$zero();
  record.id = 0xffffffff - index;
  return location(record);
});
const symbol = NewSymbol();
const id = SymbolIdGenerator.GetSymbolId(location(SymbolIdGenerator.$zero()), symbol);
assert.ok(id > 0xffffffffn);
const alias = location(TypeAlias.$fromStorage({
  __go_symbol: symbol, typeArguments: RuntimeSlice.literal(values).slice(1, 49, null),
}));
for (const length of [0, 1, 2, 3, 4, 45, 46, 47, 48, 57, 58, 59, 257]) {
  const types = RuntimeSlice.literal(values).slice(0, length, null);
  emit(keys.getTypeListKey(types));
  for (const selected of [undefined, alias]) {
    for (const flag of [false, true]) {
      emit(keys.getTypeInstantiationKey(types, selected, flag));
      emit(keys.getConditionalTypeKey(types, selected, flag));
    }
    emit(keys.getIndexedAccessKey(values[1], values[0], 0x80000004, selected));
  }
}
assert.equal(GetSymbolId(symbol), id);
for (const identity of [false, true]) {
  emit(...keys.getRelationKey(values[0], values[1], 0x80000002, identity, false));
  emit(...keys.getRelationKey(values[1], values[0], 0x80000002, identity, false));
}

const checker = location(Checker.$zero());
const parameter = Checker.newTypeParameter(checker, undefined);
Type.AsTypeParameter(parameter).value.constraint = values[0];
Type.AsConstrainedType(parameter).value.resolvedBaseConstraint = values[0];
function reference(target) {
  const result = Checker.newObjectType(checker, ObjectFlagsReference, undefined);
  Type.AsObjectType(result).value.target = target;
  Type.AsTypeReference(result).value.resolvedTypeArguments = RuntimeSlice.literal([parameter, parameter]);
  return result;
}
const first = reference(values[1]);
const second = reference(values[2]);
const both = IntersectionStateSource | IntersectionStateTarget;
for (const ignore of [false, true]) {
  const result = keys.getRelationKey(first, second, both, false, ignore);
  assert.equal(result[1], !ignore);
  emit(...result);
  emit(...keys.getRelationKey(second, first, both, true, ignore));
  emit(...keys.getRelationKey(first, values[0], IntersectionStateSource, false, ignore));
}
assert.throws(() => keys.getTypeListKey(RuntimeSlice.literal([undefined])), GoPanic);
assert.throws(() => keys.getIndexedAccessKey(undefined, first, 0, alias), GoPanic);
assert.throws(() => keys.getRelationKey(first, undefined, 0, false, false), GoPanic);

const scratch = await mkdtemp(join(root, ".temp/checker-keys-"));
const source = join(root, "vendor/typescript-go/tsc");
const entry = join(scratch, "main.go");
await writeFile(entry, `package main
import "github.com/microsoft/TypeScript/tsc/internal/checker"
func main() { checker.PrintCheckerKeys() }
`);
const overlay = join(scratch, "overlay.json");
await writeFile(overlay, JSON.stringify({
  Replace: {
    [join(source, "cmd/tsts-keys/main.go")]: entry,
    [join(source, "internal/checker/tsts_keys.go")]: join(root, "test/fixtures/checker-keys.go"),
  },
}));
const native = spawnSync("go", ["run", "-overlay=" + overlay, "./cmd/tsts-keys"], {
  cwd: source, encoding: "utf8",
});
assert.equal(native.status, 0, native.stderr);
const expected = native.stdout.trim().split("\n");
assert.equal(rows.length, expected.length);
rows.forEach((row, index) => assert.equal(row, expected[index], "checker key " + index));
await removeSuccessfulScratchTree(root, scratch);
console.log(`checker keys: ${rows.length} hashes and constraint flags match native TS-Go`);
