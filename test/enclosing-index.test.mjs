import assert from "node:assert/strict";
import test from "node:test";
import { createEnclosingIndexes } from "../implementations/enclosing-index.ts";

test("enclosing views retain the latest location independently on the same storage", () => {
  const createIndex = createEnclosingIndexes();
  const views = Array.from({ length: 6 }, () => createIndex());
  const anchor = { kind: 1 };
  const locations = views.map((view, depth) => {
    assert.equal(view.get(anchor), undefined);
    const location = { depth };
    view.set(anchor, location);
    return location;
  });
  const replacement = { depth: 2 };
  views[2].set(anchor, replacement);
  locations[2] = replacement;
  anchor.kind = 3;
  for (const [position, view] of views.entries()) {
    assert.equal(view.get(anchor) === locations[position], true);
    assert.equal(view.get({ kind: anchor.kind }), undefined);
  }
  assert.equal(createIndex().get(anchor), undefined);
  assert.equal(createEnclosingIndexes()().get(anchor), undefined);
  assert.deepEqual(Object.keys(anchor), ["kind"]);
  assert.equal(Object.getOwnPropertySymbols(anchor).length, 1);
});

test("enclosing locations reject unowned storage and cannot cross independent records", () => {
  const index = createEnclosingIndexes()();
  const original = { kind: 2 };
  const other = { kind: 2 };
  const first = {};
  const second = {};
  index.set(original, first);
  index.set(other, second);
  assert.equal(index.get(original) === first, true);
  assert.equal(index.get(other) === second, true);
  assert.throws(() => index.set(Object.freeze({ kind: 2 }), first), TypeError);
});

test("a second view links the original head without reading it twice", () => {
  const createIndex = createEnclosingIndexes();
  const outer = createIndex();
  const inner = createIndex();
  const anchor = { tag: 1 };
  const outerLocation = {};
  const innerLocation = {};
  const replacement = {};
  outer.set(anchor, outerLocation);
  const [slot] = Object.getOwnPropertySymbols(anchor);
  let chain = anchor[slot];
  let reads = 0;
  Object.defineProperty(anchor, slot, {
    get() { reads++; return chain; },
    set(value) { chain = value; },
  });
  inner.set(anchor, innerLocation);
  assert.equal(reads, 1);
  outer.set(anchor, replacement);
  assert.equal(reads, 2);
  assert.equal(outer.get(anchor) === replacement, true);
  assert.equal(inner.get(anchor) === innerLocation, true);
  const independent = createEnclosingIndexes()();
  assert.equal(independent.get(anchor), undefined);
  independent.set(anchor, outerLocation);
  assert.equal(outer.get(anchor) === replacement, true);
  assert.equal(independent.get(anchor) === outerLocation, true);
  assert.equal(Object.getOwnPropertySymbols(anchor).length, 2);
});
