import { loadPointer } from "@tsonic/core/lang.js";
import type { Pointer } from "@tsonic/core/types.js";
import { GoPanic } from "@gotots/runtime/panic.js";
import type { gostring } from "@gotots/runtime/scalars.js";
import {
  SymbolMap,
  type Symbol as AstSymbol,
} from "../../modules/github.com/microsoft/!type!script/tsc/internal/ast/symbol.js";
import {
  type LazyState,
  ObjectFlagsClassOrInterface,
  ObjectFlagsReference,
  StructuredType,
  Type,
  TypeReference,
  typeKindTuple,
  typeKindTypeReference,
} from "../../modules/github.com/microsoft/!type!script/tsc/internal/checker/types.js";

/**
 * @go github.com/microsoft/TypeScript/tsc/internal/checker#(*StructuredType).getLazyState
 */
export function getLazyState(
  receiver: Pointer<StructuredType> | undefined,
): Pointer<LazyState> | undefined {
  const owner = loadPointer(receiver ?? GoPanic.nilPointer());
  const type = owner.ConstrainedType.TypeBase.Type;
  const mask = ObjectFlagsClassOrInterface | ObjectFlagsReference;
  if ((type.objectFlags & mask) === 0) return undefined;
  if (type.kind < typeKindTypeReference || type.kind > typeKindTuple) GoPanic.nilPointer();
  const reference = TypeReference.$enclosing(Type.$storageOf(type));
  return loadPointer(reference).lazy;
}

/**
 * @go github.com/microsoft/TypeScript/tsc/internal/checker#(*StructuredType).getMember
 */
export function getMember(
  receiver: Pointer<StructuredType> | undefined,
  name: gostring,
): Pointer<AstSymbol> | undefined {
  const owner = loadPointer(receiver ?? GoPanic.nilPointer());
  if (owner.members !== undefined) return SymbolMap.Get(owner.members, name);

  const lazy = StructuredType.getLazyState(receiver);
  if (lazy === undefined) return undefined;
  const layout = loadPointer(lazy).layout;
  const members = loadPointer(layout ?? GoPanic.nilPointer()).members;
  const index = SymbolMap.Find(members, name);
  if (index < 0) return undefined;
  const properties = owner.properties;
  const existing = properties.isNil() ? undefined : properties.get(index);
  return existing ?? StructuredType.getPropertyAt(receiver, index);
}
