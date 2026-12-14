import { GoArray } from "@gotots/runtime/array.js";
import type { GoMapValue } from "@gotots/runtime/map.js";
import type { int, uint64 } from "@gotots/runtime/scalars.js";
import { RuntimeSlice } from "@gotots/runtime/slice.js";
import type { GoContainerStorage } from "@gotots/runtime/storage.js";
import type { Pointer } from "@tsonic/core/types.js";
import { LinkStore, PagedLinkStore } from "../../modules/github.com/microsoft/!type!script/tsc/internal/core/linkstore.js";
import type { Arena } from "../../modules/github.com/microsoft/!type!script/tsc/internal/core/arena.js";
import { GoPanic } from "@gotots/runtime/panic.js";
import { allocatePointer, loadPointer } from "@tsonic/core/lang.js";

/** @go github.com/microsoft/TypeScript/tsc/internal/core#(*Arena).New kernel */
export function arenaNew<T>(
  arenaPointer: Pointer<Arena<T>> | undefined,
  _sliceCapacity: (slice: RuntimeSlice<GoContainerStorage<T>>) => int,
  _convertSlice: (
    slice: RuntimeSlice<GoContainerStorage<T>>,
  ) => RuntimeSlice<GoContainerStorage<T>>,
  _copyValue: (value: T) => T,
  _fromContainerStorage: (value: GoContainerStorage<T>) => T,
  _indexAddress: (
    slice: RuntimeSlice<GoContainerStorage<T>>,
    index: int,
  ) => Pointer<T> | undefined,
  _sliceLength: (slice: RuntimeSlice<GoContainerStorage<T>>) => int,
  _toContainerStorage: (value: T) => GoContainerStorage<T>,
  zeroValue: () => T,
): Pointer<T> | undefined {
  if (arenaPointer === undefined) {
    GoPanic.raiseRuntime("invalid memory address or nil pointer dereference");
  }
  return allocatePointer(zeroValue());
}

/** @go github.com/microsoft/TypeScript/tsc/internal/core#(*LinkStore).Get kernel */
export function linkStoreGet<K, V>(
  storePointer: Pointer<LinkStore<K, V>> | undefined,
  _sliceCapacity: (slice: RuntimeSlice<GoContainerStorage<V>>) => int,
  _convertSlice: (
    slice: RuntimeSlice<GoContainerStorage<V>>,
  ) => RuntimeSlice<GoContainerStorage<V>>,
  _copyValue: (value: V) => V,
  _fromContainerStorage: (value: GoContainerStorage<V>) => V,
  _indexAddress: (
    slice: RuntimeSlice<GoContainerStorage<V>>,
    index: int,
  ) => Pointer<V> | undefined,
  _sliceLength: (slice: RuntimeSlice<GoContainerStorage<V>>) => int,
  constructMap: (
    zero: Pointer<V> | undefined,
  ) => GoMapValue<K, Pointer<V> | undefined>,
  _toContainerStorage: (value: V) => GoContainerStorage<V>,
  zeroValue: () => V,
  key: K,
): Pointer<V> | undefined {
  const store = LinkStore.$storageOf(
    loadPointer(
      storePointer ??
        GoPanic.raiseRuntime("invalid memory address or nil pointer dereference"),
    ),
  );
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

const pageSize = 256;
type Link<V> = Pointer<V> | undefined;
type Page<V> = Pointer<GoArray<Link<V>, typeof pageSize>> | undefined;
type Pages<V> = RuntimeSlice<Page<V>>;

function growPages<V>(pages: Pages<V>, length: number): Pages<V> {
  if (length <= pages.capacity) return pages.slice(0, length, null);
  const capacity = RuntimeSlice.$grownCapacity(pages.capacity, length);
  const result = RuntimeSlice.make<Page<V>>(length, capacity, undefined);
  RuntimeSlice.copy(result, pages.slice(0, pages.capacity, null));
  return result;
}

/** @go github.com/microsoft/TypeScript/tsc/internal/core#(*PagedLinkStore).Get kernel */
export function pagedLinkStoreGet<V>(
  receiver: Pointer<PagedLinkStore<V>> | undefined,
  _capacity: (slice: RuntimeSlice<GoContainerStorage<V>>) => int,
  _convertSlice: (slice: RuntimeSlice<GoContainerStorage<V>>) => RuntimeSlice<GoContainerStorage<V>>,
  _convertPages: (pages: Pages<V>) => Pages<V>,
  _copyPage: (page: Page<V>) => Page<V>,
  _copyValue: (value: V) => V,
  _fromPage: (page: Page<V>) => Page<V>,
  _fromStorage: (value: GoContainerStorage<V>) => V,
  _indexAddress: (slice: RuntimeSlice<GoContainerStorage<V>>, index: int) => Link<V>,
  _readPage: (pages: Pages<V>, index: uint64) => Page<V>,
  _readLink: (page: Page<V>, index: uint64) => Link<V>,
  _length: (slice: RuntimeSlice<GoContainerStorage<V>>) => int,
  _pageCount: (pages: Pages<V>) => int,
  _toPage: (page: Page<V>) => Page<V>,
  _toStorage: (value: V) => GoContainerStorage<V>,
  zeroValue: () => V,
  _zeroPage: () => Page<V>,
  key: uint64,
): Link<V> {
  const store = PagedLinkStore.$storageOf(loadPointer(
    receiver ?? GoPanic.raiseRuntime("invalid memory address or nil pointer dereference"),
  ));
  const index = Number(key);
  const pageIndex = Math.floor(index / pageSize);
  let pages = store.pages;
  if (pageIndex >= pages.length) {
    pages = growPages(pages, pageIndex + 1);
    store.pages = pages;
  }
  let page = pages.get(pageIndex);
  if (page === undefined) {
    page = allocatePointer(GoArray.zero<Link<V>, typeof pageSize>(pageSize, undefined));
    pages.set(pageIndex, page);
  }
  const links = loadPointer(page);
  const slot = index % pageSize;
  let link = links.get(slot);
  if (link === undefined) {
    link = allocatePointer(zeroValue());
    links.set(slot, link);
  }
  return link;
}

/** @go github.com/microsoft/TypeScript/tsc/internal/core#(*PagedLinkStore).TryGet kernel */
export function pagedLinkStoreTryGet<V>(
  receiver: Pointer<PagedLinkStore<V>> | undefined,
  _readPage: (pages: Pages<V>, index: uint64) => Page<V>,
  _readLink: (page: Page<V>, index: uint64) => Link<V>,
  _pageCount: (pages: Pages<V>) => int,
  key: uint64,
): Link<V> {
  const pages = PagedLinkStore.$storageOf(loadPointer(
    receiver ?? GoPanic.raiseRuntime("invalid memory address or nil pointer dereference"),
  )).pages;
  const index = Number(key);
  const pageIndex = Math.floor(index / pageSize);
  if (pageIndex >= pages.length) return undefined;
  const page = pages.get(pageIndex);
  return page === undefined ? undefined : loadPointer(page).get(index % pageSize);
}
