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
console.log("checker addresses: five type headers and eight mapper producers retain their own storage");
