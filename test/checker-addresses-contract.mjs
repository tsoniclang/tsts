import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const output = resolve(process.argv[2], ".temp/target/out");
const internal = "github.com/microsoft/!type!script/tsc/internal";
const moduleAt = path => import(pathToFileURL(join(output, path)).href);
const { location, propertyLocation, sameLocation } = await moduleAt(
  "node_modules/@tsonic/typescript-runtime/dist/location.js",
);
const { RuntimeSlice } = await moduleAt("node_modules/@gotots/runtime/slice.js");
const { $initialize } = await moduleAt("packages/" + internal + "/ast/package.js");
$initialize();
const checkerRoot = "modules/" + internal + "/checker/";
const { Checker } = await moduleAt(checkerRoot + "checker.js");
const types = await moduleAt(checkerRoot + "types.js");
const mapper = await moduleAt(checkerRoot + "mapper.js");
const { Node } = await moduleAt("modules/" + internal + "/ast/ast.js");
const { $goMap$MapOf_PointerTo_Named_ast$Node_To_PointerTo_Named_checker$Type: NodeTypes } =
  await moduleAt("support/maps.js");
const { LocationMap } = await moduleAt("node_modules/@tsonic/typescript-runtime/dist/index.js");
const { GoPanic } = await moduleAt("node_modules/@gotots/runtime/panic.js");

function checkLocation(address, owner, field) {
  const live = propertyLocation(owner, field);
  assert.equal(Object.isFrozen(address), true);
  assert.equal(sameLocation(address, live), true);
  assert.equal(address.value === owner[field], true);
  assert.throws(() => { address.value = {}; }, TypeError);
  return live;
}

const direct = storage => storage.StructuredType;
const reference = storage => storage.TypeReference.ObjectType.StructuredType;
const combined = storage => storage.UnionOrIntersectionType.StructuredType;
const indexSlots = new Set();
function recordSlot(anchor) {
  const slots = Object.getOwnPropertySymbols(anchor);
  assert.equal(slots.length, 1);
  indexSlots.add(slots[0]);
}
for (const [record, field, structure] of [
  [types.ObjectType, "StructuredType", direct],
  [types.InterfaceType, "TypeReference", reference],
  [types.UnionOrIntersectionType, "StructuredType", direct],
  [types.UnionType, "UnionOrIntersectionType", combined],
  [types.IntersectionType, "UnionOrIntersectionType", combined],
]) {
  const original = record.$zeroStorage();
  const header = original[field];
  const anchor = structure(original).ConstrainedType.TypeBase.Type;
  const parent = location(original);
  const address = record.$prefix(parent);
  const live = checkLocation(address, original, field);
  assert.equal(record.$enclosing(anchor) === parent, true);
  recordSlot(anchor);
  const incoming = record.$zeroStorage();
  const incomingAnchor = structure(incoming).ConstrainedType.TypeBase.Type;
  incomingAnchor.flags = 17;
  record.$assign(original, incoming);
  assert.equal(header === address.value && header === live.value, true);
  assert.equal(structure(original).ConstrainedType.TypeBase.Type === anchor, true);
  assert.equal(anchor.flags, 17);
  incomingAnchor.flags = 9;
  assert.equal(anchor.flags, 17);
  assert.equal(record.$enclosing(anchor) === parent, true);
  assert.equal(sameLocation(record.$prefix(location(incoming)), address), false);
}

const checker = location(Checker.$zero());
const empty = RuntimeSlice.nil();
const simple = mapper.newSimpleTypeMapper(undefined, undefined);
const array = mapper.newArrayTypeMapper(empty, empty);
const context = Checker.newInferenceContextWorker(
  checker, empty, undefined, 0, checker.value.compareTypesAssignable,
).value;
for (const [address, record, kind] of [
  [simple, mapper.SimpleTypeMapper, mapper.TypeMapperKindSimple],
  [array, mapper.ArrayTypeMapper, mapper.TypeMapperKindArray],
  [mapper.newArrayToSingleTypeMapper(empty, undefined),
    mapper.ArrayToSingleTypeMapper, mapper.TypeMapperKindArrayToSingle],
  [mapper.newDeferredTypeMapper(empty, empty), mapper.DeferredTypeMapper, mapper.TypeMapperKindDeferred],
  [mapper.newFunctionTypeMapper(undefined), mapper.FunctionTypeMapper, mapper.TypeMapperKindFunction],
  [mapper.newMergedTypeMapper(simple, array), mapper.MergedTypeMapper, mapper.TypeMapperKindMerged],
  [mapper.newCompositeTypeMapper(checker, simple, array),
    mapper.CompositeTypeMapper, mapper.TypeMapperKindComposite],
  [context.mapper, mapper.InferenceTypeMapper, mapper.TypeMapperKindInference],
  [context.nonFixingMapper, mapper.InferenceTypeMapper, mapper.TypeMapperKindInference],
]) {
  assert.equal(mapper.TypeMapper.Kind(address), kind);
  const owner = record.$enclosing(address.value);
  recordSlot(address.value);
  const live = checkLocation(address, owner.value.TypeMapperBase, "TypeMapper");
  assert.equal(live.value.kind, kind);
  assert.equal(sameLocation(address, propertyLocation(
    mapper.TypeMapperBase.$copy(owner.value.TypeMapperBase), "TypeMapper",
  )), false);
}
assert.equal(sameLocation(context.mapper, context.nonFixingMapper), false);
for (const [address, fixing] of [[context.mapper, true], [context.nonFixingMapper, false]]) {
  const actual = mapper.InferenceTypeMapper.$enclosing(address.value);
  assert.equal(actual.value === context.mapperStorage.get(fixing ? 0 : 1), true);
  assert.equal(actual.value.fixing, fixing);
}
assert.equal(indexSlots.size, 1);

const node = Node.$zero();
const pair = { left: node, right: node };
const left = propertyLocation(pair, "left");
const right = propertyLocation(pair, "right");
const first = location(types.Type.$zero());
const second = location(types.Type.$zero());
const table = NodeTypes.make(0, [[left, first], [undefined, undefined], [right, second]]);
assert.ok(table.buckets instanceof LocationMap);
assert.equal(table.length(), 3);
assert.equal(table.lookup(left) === first, true);
assert.equal(table.lookup(right) === second, true);
assert.deepEqual(table.lookupOk(undefined), [undefined, true]);
const alias = propertyLocation(pair, "left");
table.store(alias, second);
assert.equal(table.length(), 3);
assert.equal(table.lookup(left) === second, true);
assert.equal(table.keys()[0] === left, true);
table.delete(alias);
assert.deepEqual(table.lookupOk(left), [undefined, false]);
assert.equal(table.lookup(right) === second, true);
table.store(alias, first);
assert.equal(table.keys()[1] === right && table.keys()[2] === alias, true);
table.delete(right);
assert.equal(table.lookup(left) === first, true);
table.clear();
assert.equal(table.length(), 0);
assert.equal(table.keys().length, 0);
const nil = NodeTypes.nil();
assert.deepEqual(nil.lookupOk(undefined), [undefined, false]);
assert.throws(() => nil.store(left, first), GoPanic);
console.log("checker addresses: one shared binding, independent type and mapper owners, ordered node locations");
