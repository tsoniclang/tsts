import { Uint64 } from "@gotots/gostdlib/sync/atomic.js";
import { GoArray } from "@gotots/runtime/array.js";
import { GoMap } from "@gotots/runtime/map.js";
import { GoPanic } from "@gotots/runtime/panic.js";
import type { bool, uint64 } from "@gotots/runtime/scalars.js";
import { RuntimeSlice } from "@gotots/runtime/slice.js";
import { addressOf, allocatePointer, loadPointer } from "@tsonic/core/lang.js";
import type { Pointer } from "@tsonic/core/types.js";
import type { Node } from "../../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";
import type { Symbol as AstSymbol } from "../../modules/github.com/microsoft/!type!script/tsc/internal/ast/symbol.js";
import { NodeIdGenerator, SymbolIdGenerator } from "../../modules/github.com/microsoft/!type!script/tsc/internal/ast/utilities.js";
import type { nodeLinkStore, symbolLinkStore } from "../../modules/github.com/microsoft/!type!script/tsc/internal/checker/links.js";
import type { LinkStore, PagedLinkStore } from "../../modules/github.com/microsoft/!type!script/tsc/internal/core/linkstore.js";
import { linkStoreGet } from "./core-hotpaths.js";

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

interface Links<V> {
  pages: PagedLinkStore<V>;
  links: LinkStore<uint64, V>;
}

function sparseMap<V>(zero: Link<V>): GoMap<uint64, Link<V>> {
  return GoMap.make<uint64, Link<V>>(zero, 0, []);
}

function sparseLink<V>(owner: Links<V>, id: uint64, zeroValue: (() => V) | undefined): Link<V> {
  return zeroValue === undefined
    ? owner.links.entries.lookup(id)
    : linkStoreGet<uint64, V>(addressOf(owner.links), sparseMap<V>, zeroValue, id);
}

function link<V>(owner: Links<V>, id: uint64, zeroValue: (() => V) | undefined): Link<V> {
  if (id < 0x1_0000_0000_0000n || id > 0x1_0000_00ff_ffffn) {
    return sparseLink(owner, id, zeroValue);
  }
  const store = owner.pages;
  const index = Number(id) & 0xff_ffff;
  const pageSize = 256;
  const pageIndex = index >>> 8;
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
  const slot = index & (pageSize - 1);
  let link = links.get(slot);
  if (link === undefined && zeroValue !== undefined) {
    link = allocatePointer(zeroValue());
    links.set(slot, link);
  }
  return link;
}

function nodeLink<V>(
  receiver: Pointer<nodeLinkStore<V>> | undefined,
  key: Pointer<Node> | undefined,
  zeroValue: (() => V) | undefined,
): Link<V> {
  const store = loadPointer(receiver ?? GoPanic.nilPointer());
  const id = Uint64.Load(loadPointer(key ?? GoPanic.nilPointer()).id);
  return link(store, id === 0n ? NodeIdGenerator.GetNodeId(addressOf(store.gen), key) : id, zeroValue);
}

/**
 * @goFile github.com/microsoft/TypeScript/tsc/internal/checker#links.go
 * @go github.com/microsoft/TypeScript/tsc/internal/checker#(*nodeLinkStore).Get kernel zero:V
 */
export function getNodeLink<V>(
  receiver: Pointer<nodeLinkStore<V>> | undefined,
  zeroValue: () => V,
  key: Pointer<Node> | undefined,
): Link<V> {
  return nodeLink(receiver, key, zeroValue);
}

/** @go github.com/microsoft/TypeScript/tsc/internal/checker#(*nodeLinkStore).Has */
export function hasNodeLink<V>(
  receiver: Pointer<nodeLinkStore<V>> | undefined,
  key: Pointer<Node> | undefined,
): bool {
  return nodeLink(receiver, key, undefined) !== undefined;
}

/** @go github.com/microsoft/TypeScript/tsc/internal/checker#(*nodeLinkStore).TryGet */
export function tryGetNodeLink<V>(
  receiver: Pointer<nodeLinkStore<V>> | undefined,
  key: Pointer<Node> | undefined,
): Link<V> {
  return nodeLink(receiver, key, undefined);
}

function symbolLink<V>(
  receiver: Pointer<symbolLinkStore<V>> | undefined,
  key: Pointer<AstSymbol> | undefined,
  zeroValue: (() => V) | undefined,
): Link<V> {
  const store = loadPointer(receiver ?? GoPanic.nilPointer());
  const id = Uint64.Load(loadPointer(key ?? GoPanic.nilPointer()).id);
  return link(store, id === 0n ? SymbolIdGenerator.GetSymbolId(addressOf(store.gen), key) : id, zeroValue);
}

/** @go github.com/microsoft/TypeScript/tsc/internal/checker#(*symbolLinkStore).Get kernel zero:V */
export function getSymbolLink<V>(
  receiver: Pointer<symbolLinkStore<V>> | undefined,
  zeroValue: () => V,
  key: Pointer<AstSymbol> | undefined,
): Link<V> {
  return symbolLink(receiver, key, zeroValue);
}

/** @go github.com/microsoft/TypeScript/tsc/internal/checker#(*symbolLinkStore).Has */
export function hasSymbolLink<V>(
  receiver: Pointer<symbolLinkStore<V>> | undefined,
  key: Pointer<AstSymbol> | undefined,
): bool {
  return symbolLink(receiver, key, undefined) !== undefined;
}

/** @go github.com/microsoft/TypeScript/tsc/internal/checker#(*symbolLinkStore).TryGet */
export function tryGetSymbolLink<V>(
  receiver: Pointer<symbolLinkStore<V>> | undefined,
  key: Pointer<AstSymbol> | undefined,
): Link<V> {
  return symbolLink(receiver, key, undefined);
}
