import { GoArray } from "@gotots/runtime/array.js";
import type { GoMapValue } from "@gotots/runtime/map.js";
import type { int, uint64 } from "@gotots/runtime/scalars.js";
import { RuntimeSlice } from "@gotots/runtime/slice.js";
import type { Pointer } from "@tsonic/core/types.js";
import type { LinkStore, PagedLinkStore } from "../../modules/github.com/microsoft/!type!script/tsc/internal/core/linkstore.js";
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

type Link<V> = Pointer<V> | undefined;
type Page<V> = Pointer<GoArray<Link<V>, 256>> | undefined;
type Pages<V> = RuntimeSlice<Page<V>>;

function growPages<V>(pages: Pages<V>, length: number): Pages<V> {
  if (length <= pages.capacity) return pages.slice(0, length, null);
  const capacity = RuntimeSlice.$grownCapacity(pages.capacity, length);
  const result = RuntimeSlice.make<Page<V>>(length, capacity, undefined);
  RuntimeSlice.copy(result, pages.slice(0, pages.capacity, null));
  return result;
}

/** @go github.com/microsoft/TypeScript/tsc/internal/core#(*PagedLinkStore).Get kernel zero:V */
export function pagedLinkStoreGet<V>(
  receiver: Pointer<PagedLinkStore<V>> | undefined,
  zeroValue: () => V,
  key: uint64,
): Link<V> {
  return pageLink(receiver, key, zeroValue);
}

function pageLink<V>(
  receiver: Pointer<PagedLinkStore<V>> | undefined,
  key: uint64,
  zeroValue: (() => V) | undefined,
): Link<V> {
  const pageSize = 256;
  const store = loadPointer(receiver ?? GoPanic.nilPointer());
  const index = Number(key);
  const pageIndex = Math.floor(index / pageSize);
  let pages = store.pages;
  if (pageIndex >= pages.length) {
    if (zeroValue === undefined) return undefined;
    pages = growPages(pages, pageIndex + 1);
    store.pages = pages;
  }
  let page = pages.get(pageIndex);
  if (page === undefined) {
    if (zeroValue === undefined) return undefined;
    page = allocatePointer(GoArray.zero<Link<V>, typeof pageSize>(pageSize, undefined));
    pages.set(pageIndex, page);
  }
  const links = loadPointer(page);
  const slot = index % pageSize;
  let link = links.get(slot);
  if (link === undefined && zeroValue !== undefined) {
    link = allocatePointer(zeroValue());
    links.set(slot, link);
  }
  return link;
}

/** @go github.com/microsoft/TypeScript/tsc/internal/core#(*PagedLinkStore).TryGet */
export function pagedLinkStoreTryGet<V>(
  receiver: Pointer<PagedLinkStore<V>> | undefined,
  key: uint64,
): Link<V> {
  return pageLink(receiver, key, undefined);
}
