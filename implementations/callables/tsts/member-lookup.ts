import { loadPointer } from "@tsonic/core/lang.js";
import type { Pointer } from "@tsonic/core/types.js";
import { GoPanic } from "@gotots/runtime/panic.js";
import type { gostring } from "@gotots/runtime/scalars.js";
import {
  SymbolMap,
  type Symbol as AstSymbol,
} from "../../modules/github.com/microsoft/!type!script/tsc/internal/ast/symbol.js";
import { StructuredType } from "../../modules/github.com/microsoft/!type!script/tsc/internal/checker/types.js";

/**
 * @go github.com/microsoft/TypeScript/tsc/internal/checker#(*StructuredType).getMember
 * @goUses github.com/microsoft/TypeScript/tsc/internal/checker#(*StructuredType).getLazyState
 * @goUses github.com/microsoft/TypeScript/tsc/internal/checker#(*StructuredType).getPropertyAt
 */
export function getMember(
  receiver: Pointer<StructuredType> | undefined,
  name: gostring,
): Pointer<AstSymbol> | undefined {
  const owner = loadPointer(receiver ?? GoPanic.raiseRuntime("invalid memory address or nil pointer dereference"));
  if (owner.members !== undefined) return SymbolMap.Get(owner.members, name);

  const lazy = StructuredType.getLazyState(receiver);
  if (lazy === undefined) return undefined;
  const layout = loadPointer(lazy).layout;
  const members = loadPointer(layout ?? GoPanic.raiseRuntime("invalid memory address or nil pointer dereference")).members;
  const index = SymbolMap.Find(members, name);
  if (index < 0) return undefined;
  const properties = owner.properties;
  const existing = properties.isNil() ? undefined : properties.get(index);
  return existing ?? StructuredType.getPropertyAt(receiver, index);
}
