import { allocatePointer, loadPointer } from "@tsonic/core/lang.js";
import type { Pointer } from "@tsonic/core/types.js";
import { GoPanic } from "@gotots/runtime/panic.js";
import type { bool, gostring, int, int32 } from "@gotots/runtime/scalars.js";
import { RuntimeSlice } from "@gotots/runtime/slice.js";
import {
  makeEntry,
  type Symbol as AstSymbol,
  SymbolMap,
} from "../../modules/github.com/microsoft/!type!script/tsc/internal/ast/symbol.js";

type SymbolRef = Pointer<AstSymbol> | undefined;
type Table = Pointer<SymbolMap> | undefined;

interface OrderedSymbols extends SymbolMap {
  positions?: Map<string, int>;
}

function entriesOf(table: Table): OrderedSymbols {
  return loadPointer(table ?? GoPanic.raiseRuntime("invalid memory address or nil pointer dereference"));
}

/** @go github.com/microsoft/TypeScript/tsc/internal/ast#NewSymbolTableWithCapacity */
export function newTable(capacity: int): Table {
  return allocatePointer(SymbolMap.$fromStorage({
    entries: capacity > 0
      ? RuntimeSlice.make<SymbolRef>(0, capacity, undefined)
      : RuntimeSlice.nil<SymbolRef>(),
    index: RuntimeSlice.nil<int32>(),
  }));
}

/** @go github.com/microsoft/TypeScript/tsc/internal/ast#(*SymbolMap).Find */
export function find(table: Table, key: gostring): int {
  if (table === undefined) return -1;
  return entriesOf(table).positions?.get(key.text()) ?? -1;
}

/**
 * @go github.com/microsoft/TypeScript/tsc/internal/ast#(*SymbolMap).setOrAdd
 * @goUses github.com/microsoft/TypeScript/tsc/internal/ast#makeEntry
 */
export function setOrAdd(table: Table, key: gostring, symbol: SymbolRef, replace: bool): bool {
  const owner = entriesOf(table);
  const name = key.text();
  let positions = owner.positions;
  const index = positions?.get(name);
  if (index !== undefined) {
    if (replace) owner.entries.set(index, makeEntry(key, symbol));
    return replace;
  }
  const entry = makeEntry(key, symbol);
  const position = owner.entries.length;
  if (owner.entries.capacity === 0) owner.entries = RuntimeSlice.make<SymbolRef>(0, 2, undefined);
  owner.entries = owner.entries.append(undefined, [entry]);
  if (positions === undefined) {
    positions = new Map<string, int>();
    owner.positions = positions;
  }
  positions.set(name, position);
  return true;
}

/** @go github.com/microsoft/TypeScript/tsc/internal/ast#(*SymbolMap).Delete */
export function remove(table: Table, key: gostring): void {
  if (table === undefined) return;
  const owner = entriesOf(table);
  const positions = owner.positions;
  if (positions === undefined) return;
  const name = key.text();
  const index = positions.get(name);
  if (index === undefined) return;
  positions.delete(name);
  const entries = owner.entries;
  const last = entries.length - 1;
  if (index !== last) {
    for (const [member, position] of positions) {
      if (position <= index) continue;
      entries.set(position - 1, entries.get(position));
      positions.set(member, position - 1);
    }
  }
  entries.set(last, undefined);
  owner.entries = entries.slice(0, last, null);
}

/** @go github.com/microsoft/TypeScript/tsc/internal/ast#(*SymbolMap).Clone */
export function clone(table: Table): Table {
  if (table === undefined) return undefined;
  const source = entriesOf(table);
  const length = source.entries.length;
  const result = newTable(length);
  if (length !== 0) {
    const copy = entriesOf(result);
    copy.entries = copy.entries.slice(0, length, null);
    RuntimeSlice.copy(copy.entries, source.entries);
    copy.positions = new Map<string, int>(source.positions);
  }
  return result;
}

/** @go github.com/microsoft/TypeScript/tsc/internal/ast#(*SymbolMap).Clear */
export function clear(table: Table): void {
  if (table === undefined) return;
  const owner = entriesOf(table);
  if (owner.entries.length === 0) return;
  owner.positions?.clear();
  owner.entries.clear(undefined);
  owner.entries = owner.entries.slice(0, 0, null);
}
