import { allocatePointer, loadPointer } from "@tsonic/core/lang.js";
import type { Pointer } from "@tsonic/core/types.js";
import { GoPanic } from "@gotots/runtime/panic.js";
import type { bool, uint8, uint32 } from "@gotots/runtime/scalars.js";
import { RuntimeSlice } from "@gotots/runtime/slice.js";
import { GetSymbolId } from "../../modules/github.com/microsoft/!type!script/tsc/internal/ast/utilities.js";
import {
  CacheHashKey,
  isTypeReferenceWithGenericArguments,
  keyBuilder,
} from "../../modules/github.com/microsoft/!type!script/tsc/internal/checker/checker.js";
import type { IntersectionState } from "../../modules/github.com/microsoft/!type!script/tsc/internal/checker/relater.js";
import type {
  AccessFlags,
  Type,
  TypeAlias,
} from "../../modules/github.com/microsoft/!type!script/tsc/internal/checker/types.js";
import { Hash128, Uint128 } from "../../packages/github.com/zeebo/xxh3@v1.1.0/_root/package.js";

type TypeRef = Pointer<Type> | undefined;
type Alias = Pointer<TypeAlias> | undefined;
type Types = RuntimeSlice<TypeRef>;

function digest(bytes: uint8[]): CacheHashKey {
  return CacheHashKey.$fromStorage(Uint128.$storageOf(Hash128(RuntimeSlice.literal(bytes))));
}

function writeWord(bytes: uint8[], value: uint32): void {
  bytes.push(value & 255, (value >>> 8) & 255, (value >>> 16) & 255, value >>> 24);
}

function typeId(type: TypeRef): uint32 {
  return loadPointer(type ?? GoPanic.nilPointer()).id;
}

function writeTypes(bytes: uint8[], types: Types): void {
  const length = types.length;
  writeWord(bytes, length);
  writeWord(bytes, Math.floor(length / 4294967296));
  for (let index = 0; index < length; index++) {
    writeWord(bytes, typeId(types.get(index)));
  }
}

function writeAlias(bytes: uint8[], alias: Alias): void {
  if (alias === undefined) {
    bytes.push(0);
    return;
  }
  bytes.push(1);
  const record = loadPointer(alias);
  const id = GetSymbolId(record.__go_symbol);
  writeWord(bytes, Number(id & 0xffffffffn));
  writeWord(bytes, Number(id >> 32n));
  writeTypes(bytes, record.typeArguments);
}

/** @go github.com/microsoft/TypeScript/tsc/internal/checker#getTypeListKey */
export function getTypeListKey(types: Types): CacheHashKey {
  const bytes: uint8[] = [];
  writeTypes(bytes, types);
  return digest(bytes);
}

/** @go github.com/microsoft/TypeScript/tsc/internal/checker#getTypeInstantiationKey */
export function getTypeInstantiationKey(types: Types, alias: Alias, singleSignature: bool): CacheHashKey {
  const bytes: uint8[] = [];
  writeTypes(bytes, types);
  writeAlias(bytes, alias);
  if (singleSignature) bytes.push(33);
  return digest(bytes);
}

/** @go github.com/microsoft/TypeScript/tsc/internal/checker#getConditionalTypeKey */
export function getConditionalTypeKey(types: Types, alias: Alias, forConstraint: bool): CacheHashKey {
  return getTypeInstantiationKey(types, alias, forConstraint);
}

/** @go github.com/microsoft/TypeScript/tsc/internal/checker#getIndexedAccessKey */
export function getIndexedAccessKey(object: TypeRef, index: TypeRef, flags: AccessFlags, alias: Alias): CacheHashKey {
  const bytes: uint8[] = [];
  writeWord(bytes, typeId(object));
  writeWord(bytes, typeId(index));
  writeWord(bytes, flags);
  writeAlias(bytes, alias);
  return digest(bytes);
}

/** @go github.com/microsoft/TypeScript/tsc/internal/checker#getRelationKey */
export function getRelationKey(
  source: TypeRef,
  target: TypeRef,
  state: IntersectionState,
  isIdentity: bool,
  ignoreConstraints: bool,
): [CacheHashKey, bool] {
  if (isIdentity && typeId(source) > typeId(target)) {
    const first = source;
    source = target;
    target = first;
  }
  const constrained = allocatePointer<bool>(false);
  if (isTypeReferenceWithGenericArguments(source, 4, ignoreConstraints, constrained) &&
      isTypeReferenceWithGenericArguments(target, 4, ignoreConstraints, constrained) &&
      !loadPointer(constrained)) {
    const builder = allocatePointer(keyBuilder.$zero());
    keyBuilder.checker$writeByte(builder, 103);
    keyBuilder.writeGenericTypeReferences(builder, source, target);
    keyBuilder.writeUint32(builder, state);
    return [keyBuilder.hash(builder), false];
  }
  const bytes: uint8[] = [115];
  writeWord(bytes, typeId(source));
  writeWord(bytes, typeId(target));
  writeWord(bytes, state);
  return [digest(bytes), loadPointer(constrained)];
}
