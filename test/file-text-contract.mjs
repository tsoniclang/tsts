import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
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
const moduleAt = relative => import(pathToFileURL(join(output, relative)).href);
await moduleAt("program.js");
const internal = "github.com/microsoft/!type!script/tsc/internal";
const { FS, osFS } = await moduleAt(`modules/${internal}/vfs/osvfs/os.js`);
const { RootedFilePath } = await moduleAt(`modules/${internal}/tspath/rooted_path.js`);
const { readFile } = await moduleAt("implementations/tsts/physical-file.js");
const { GoPanic, GoRuntimePanicValue } = await moduleAt("node_modules/@gotots/runtime/panic.js");
assert.equal(osFS.ReadFile, readFile);
const physical = FS();
const root = mkdtempSync(join(tmpdir(), "tsts-physical-"));
try {
  const path = join(root, "café.ts");
  const rooted = name => new RootedFilePath(GoString.fromText(Buffer.from(name).toString("latin1")));
  const read = name => {
    const [contents, success] = physical.ReadFile(rooted(name));
    return [Buffer.from(contents.text(), "latin1"), success];
  };
  const failure = [Buffer.alloc(0), false];
  assert.deepEqual(read(path), failure);
  assert.deepEqual(read(root), failure);
  for (const [bytes, expected] of [
    [Buffer.alloc(0), Buffer.alloc(0)],
    [Buffer.concat([utf8, source]), source],
    [Buffer.from("\ufeffa\0é😀x", "utf16le").swap16(), source],
    [Buffer.from([0x80, 0xfe, 0, 0xf5]), Buffer.from([0x80, 0xfe, 0, 0xf5])],
  ]) {
    writeFileSync(path, bytes);
    assert.deepEqual(read(path), [expected, true]);
    assert.deepEqual(read("/" + path), failure);
  }
  assert.equal(readFile(undefined, rooted("/" + path))[1], false);
  for (let count = 0; count < 130; count++) {
    assert.throws(() => readFile(undefined, rooted(path)), failure =>
      failure instanceof GoPanic && failure.value instanceof GoRuntimePanicValue &&
      failure.value.Error().text() === "invalid memory address or nil pointer dereference");
  }
  assert.equal(read(path)[1], true);
} finally {
  rmSync(root, { recursive: true, force: true });
}
console.log("file text: byte identity, BOM, network exclusion and semaphore release match");
