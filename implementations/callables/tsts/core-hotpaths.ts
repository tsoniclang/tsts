import type { GoMapValue } from "@gotots/runtime/map.js";
import type { Pointer } from "@tsonic/core/types.js";
import type { LinkStore } from "../../modules/github.com/microsoft/!type!script/tsc/internal/core/linkstore.js";
import type { Arena } from "../../modules/github.com/microsoft/!type!script/tsc/internal/core/arena.js";
import { GoPanic } from "@gotots/runtime/panic.js";
import { allocatePointer, loadPointer } from "@tsonic/core/lang.js";

/** @go github.com/microsoft/TypeScript/tsc/internal/core#(*Arena).New kernel zero:T */
export function arenaNew<T>(
  arenaPointer: Pointer<Arena<T>> | undefined,
  zeroValue: () => T,
): Pointer<T> | undefined {
  if (arenaPointer === undefined) {
    GoPanic.nilPointer();
  }
  return allocatePointer(zeroValue());
}

/** @go github.com/microsoft/TypeScript/tsc/internal/core#(*LinkStore).Get kernel map_construct:s.entries zero:V */
export function linkStoreGet<K, V>(
  storePointer: Pointer<LinkStore<K, V>> | undefined,
  constructMap: (
    zero: Pointer<V> | undefined,
  ) => GoMapValue<K, Pointer<V> | undefined>,
  zeroValue: () => V,
  key: K,
): Pointer<V> | undefined {
  const store = loadPointer(storePointer ?? GoPanic.nilPointer());
  let value = store.entries.lookup(key);
  if (value !== undefined) {
    return value;
  }
  if (store.entries.isNil()) {
    store.entries = constructMap(undefined);
  }

  value = allocatePointer(zeroValue());
  store.entries.store(key, value);
  return value;
}
