import assert from "node:assert/strict";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const output = join(process.argv[2], ".temp", "target", "out");
const { GoString } = await import(
  pathToFileURL(join(output, "node_modules/@gotots/runtime/string-value.js")).href
);
const { decodeBytes } = await import(
  pathToFileURL(join(output, "implementations/tsts/file-text.js")).href
);

function verify(input, expected) {
  const storage = [0x5a, ...input, 0xa5];
  let reads = 0;
  for (let index = 0; index < storage.length; index++) {
    const byte = storage[index];
    Object.defineProperty(storage, index, {
      get() {
        reads++;
        assert.equal(index, reads, "read inside the source once, in order");
        return byte;
      },
    });
  }
  const window = GoString.fromRegion({ kind: "indexed", values: storage, offset: 1 }, input.length);
  const [text, ok] = decodeBytes(window);
  assert.equal(ok, true);
  assert.equal(reads, input.length);
  assert.equal(Number(text.sourceLength()), expected.length);
  for (let index = 0; index < expected.length; index++) {
    assert.equal(text.read(index), expected[index]);
  }
  assert.equal(text.text(), expected.toString("latin1"));
  assert.equal(text.slice(0, expected.length).equals(GoString.fromText(expected.toString("latin1"))), true);
  assert.equal(reads, input.length);
}

const source = Buffer.from("a\0é😀x");
const utf8 = Buffer.from([0xef, 0xbb, 0xbf]);
for (const input of [
  Buffer.alloc(0),
  Buffer.from([0xff]),
  Buffer.from([0xef, 0xbb]),
  Buffer.from([0xc0, 0x80, 0xfe, 0, 0xed, 0xa0, 0x80]),
  source,
  Buffer.alloc(4097, 0x61),
]) {
  verify(input, input);
  verify(Buffer.concat([utf8, input]), input);
}
verify(Buffer.concat([utf8, utf8, source]), Buffer.concat([utf8, source]));
for (const text of ["", "\ufeffa\0é😀x", "\ud800x\udfff", "x\ud800"]) {
  const encoded = Buffer.from("\ufeff" + text, "utf16le");
  for (const input of [encoded, Buffer.from(encoded).swap16()]) {
    verify(input, Buffer.from(text));
    verify(Buffer.concat([input, Buffer.from([0xf0])]), Buffer.from(text));
  }
}
console.log("file text: native byte indexing, BOM, malformed input and single read match");
