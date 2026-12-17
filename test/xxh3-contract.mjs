import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const [repositoryRoot] = process.argv.slice(2);
if (repositoryRoot === undefined) {
  throw new Error("repository root is required");
}

const outputRoot = join(repositoryRoot, ".temp", "target", "out");
const contract = JSON.parse(
  await readFile(
    join(repositoryRoot, "implementations", "xxh3", "contract.json"),
    "utf8",
  ),
);
if (
  typeof contract.source !== "string" ||
  !contract.source.startsWith("target/") ||
  !contract.source.endsWith(".ts")
) {
  throw new Error("XXH3 contract source must be a target TypeScript path");
}
const emittedImplementation = contract.source.slice("target/".length, -3) + ".js";
const implementation = await import(
  pathToFileURL(join(outputRoot, emittedImplementation)).href
);
const { RuntimeSlice } = await import(
  pathToFileURL(join(outputRoot, "node_modules", "@gotots", "runtime", "slice.js")).href
);

const { GoString } = await import(
  pathToFileURL(join(outputRoot, "node_modules", "@gotots", "runtime", "string-value.js")).href
);

function utf8Bytes(value) {
  return String.fromCharCode(...new TextEncoder().encode(value));
}

function digestKey(value) {
  return `${value.Hi}:${value.Lo}`;
}

function assertSameDigest(actual, expected, message) {
  assert.equal(actual.Hi, expected.Hi, `${message}: high word differs`);
  assert.equal(actual.Lo, expected.Lo, `${message}: low word differs`);
}

const native = spawnSync("go", [
  "run", "-tags=noasm", join(repositoryRoot, "test/fixtures/xxh3.go"),
], { cwd: join(repositoryRoot, "vendor/typescript-go/tsc"), encoding: "utf8" });
assert.equal(native.status, 0, native.stderr);
const reference = native.stdout.trimEnd().split("\n");
assert.equal(reference.length, 257 * 6);
for (const [index, row] of reference.entries()) {
  const [digest, short, hex] = row.split(":");
  const data = Buffer.from(hex, "hex");
  assert.equal(data.length, Math.floor(index / 6));
  const expected = { Hi: BigInt("0x" + digest.slice(0, 16)), Lo: BigInt("0x" + digest.slice(16)) };
  const offset = RuntimeSlice.literal([42, ...data, 66]).slice(1, 1 + data.length, null);
  assertSameDigest(implementation.Hash128(offset), expected, "offset slice " + index);
  const stream = implementation.New();
  const split = data.length >>> 1;
  implementation.Hasher.Write(stream, offset.slice(0, split, null));
  implementation.Hasher.Write(stream, offset.slice(split, data.length, null));
  assertSameDigest(implementation.Hasher.Sum128(stream), expected, "stream " + index);
  assert.equal(implementation.Hasher.Sum64(stream), BigInt("0x" + short), "short " + index);
  const text = GoString.fromText(data.toString("latin1"));
  assertSameDigest(implementation.HashString128(text), expected, "byte string " + index);
}

const vectors = [
  [0, 0x99aa06d3014798d8n, 0x6001c324468d497fn, 0x2d06800538d394c2n],
  [1, 0x22e0f229e62f4dfan, 0xf538d79fd227fb5an, 0xf538d79fd227fb5an],
  [2, 0x04a2717fcc5d6cf2n, 0xca7fb41bfa3ac361n, 0xca7fb41bfa3ac361n],
  [3, 0x52eaf10bc3b03bb2n, 0x269f19963904c5f5n, 0x269f19963904c5f5n],
  [4, 0xef8f35d21e5bfbban, 0xa914af2afb034157n, 0xf3e9c3051b949d8an],
  [5, 0x6e3cf477768d015an, 0x171be7fe882681e9n, 0xf1d2c5d9849a57ddn],
  [6, 0x040bcf32abc32372n, 0x6ed18343fd4fd032n, 0xcf78f1cf7d0dce48n],
  [7, 0x7eaa6d7975e56d90n, 0x7c4d7ff2cb707838n, 0x751dde68a86e0bd9n],
  [8, 0x71dab3aa98a5b530n, 0x5a6a826bc4255f2dn, 0x651ef4beb4e32308n],
  [9, 0xc4311f9a26364129n, 0x5c0ca975aec38546n, 0x88d16167f14d6e59n],
  [10, 0x3de2283dbc53ba1bn, 0xf5c604d4f626c8d3n, 0xf793d6cafac08e2dn],
  [11, 0x17250e9e70378355n, 0xe667c00f0fbe60fan, 0xa21c5a0fbda56a38n],
  [12, 0xf005a397e37936c8n, 0x11a2fe404b5b9555n, 0x9aa05887ecee6d2en],
  [13, 0x25e54017e9c3d6adn, 0x28b76230bc68b239n, 0x68b766cae2bf65ben],
  [14, 0xa46f3843a234fe3bn, 0xb0b67e81edce6deen, 0x3687db7aeec660cbn],
  [15, 0x08984f7b2641f5b4n, 0x9070196e45fbb7c0n, 0x29fe0e51dfe0b902n],
  [16, 0xa8e548c93765f99bn, 0x7276240e195aea9dn, 0x525dfb9b71e2ec3an],
  [17, 0xfca58b16181417d1n, 0x6d9aaec4f1d172ddn, 0x0a3a88d987e14362n],
  [32, 0xb45d8a40cf80b804n, 0x5db84f5b0af02de6n, 0x7fbe0b1ced61e6een],
  [33, 0xa85580237ff042f7n, 0x201488f53d557664n, 0x432ab0df4030033cn],
  [64, 0x2da1b53f4d179615n, 0xe3ff7f395a52f551n, 0x27e5233f79bc9e0an],
  [65, 0x16c70e2e627458a5n, 0x7568cb2adc5d144dn, 0x7a8388ee84ab4f56n],
  [96, 0x65d3f430afa6d272n, 0xae4e8f79440c85c6n, 0xe3540cf3ca182d40n],
  [97, 0x985c5cb4f6dd682en, 0x39511a3f64c728c8n, 0xb063a022148087fan],
  [128, 0x8f0924f2007bdca4n, 0x7fcb12535271280dn, 0x2aba8a3ad344be43n],
  [129, 0x43fa70b61ed0057bn, 0x9b6ec5557577c86cn, 0xcd0c1cb502199f40n],
  [160, 0x41370b346d5dffc4n, 0xe604f46fd210bedcn, 0x6d461dc944f62d78n],
  [161, 0x8e7f4851c641b9den, 0x3524cda00f824144n, 0x93fb4e6638c7b609n],
  [239, 0xf13b3128db3e560cn, 0x01c3017ea4ea0affn, 0x1bc3af0ca60a8439n],
  [240, 0xdbe31f16a3df338en, 0x5f8116e04343267fn, 0x00d02772954868b2n],
  [241, 0x03e177b740529ff8n, 0x11af740044234d11n, 0x11af740044234d11n],
  [256, 0xba7fa413db77653fn, 0x130ab464539f5fc4n, 0x130ab464539f5fc4n],
  [257, 0xd31370e0a1f87ed5n, 0x6820dc74afb86254n, 0x6820dc74afb86254n],
  [1023, 0x941a5c9efe93cadcn, 0xbfddf93278aec2fdn, 0xbfddf93278aec2fdn],
  [1024, 0x42e1e9d771e1accen, 0xb9b57c0428d85e8en, 0xb9b57c0428d85e8en],
  [1025, 0x4adc988b9a97fe17n, 0xece5a2866c832895n, 0xece5a2866c832895n],
  [2048, 0x26579d0fd10bfd23n, 0x6c55c8d8000cbf20n, 0x6c55c8d8000cbf20n],
  [2049, 0xe0659c36eae35adan, 0x85984c56a0141d49n, 0x85984c56a0141d49n],
  [8194, 0xcb6ef7fbcc48e375n, 0xb679123d926c8a4fn, 0xb679123d926c8a4fn],
];

const input = Array.from({ length: 8194 }, (_, index) =>
  (index * 37 + Math.floor(index / 7) + 173) & 255,
);
for (const [length, Hi, Lo, short] of vectors) {
  const data = input.slice(0, length);
  const value = GoString.fromText(String.fromCharCode(...data));
  const expected = { Hi, Lo };
  assertSameDigest(implementation.HashString128(value), expected, `string[${length}]`);
  assertSameDigest(implementation.Hash128(RuntimeSlice.literal(data)), expected, `slice[${length}]`);
  const hasher = implementation.New();
  for (let offset = 0; offset < length; offset += 43) {
    const chunk = data.slice(offset, offset + 43);
    const [count, error] = offset % 2 === 0
      ? implementation.Hasher.Write(hasher, RuntimeSlice.literal(chunk))
      : implementation.Hasher.WriteString(hasher, GoString.fromText(String.fromCharCode(...chunk)));
    assert.equal(count, chunk.length);
    assert.equal(error, undefined);
  }
  assertSameDigest(implementation.Hasher.Sum128(hasher), expected, `stream[${length}]`);
  assert.equal(implementation.Hasher.Sum64(hasher), short, `trace[${length}]`);
  assertSameDigest(implementation.Hasher.Sum128(hasher), expected, `repeat[${length}]`);
}

const corpus = [
  "",
  "a",
  "ab",
  "abc",
  "typescript",
  "TypeScript",
  "typescript\0",
  "typescript-go",
  utf8Bytes("Δcompiler🙂"),
  "\xff",
  "\x80",
  "a\xc3b",
  "x".repeat(31),
  "x".repeat(32),
  "x".repeat(33),
  ...Array.from({ length: 10_000 }, (_, index) =>
    `source-file:${index}:${(index * 2_654_435_761) >>> 0}`,
  ),
];
const digests = new Set();
for (const value of corpus) {
  const first = implementation.HashString128(GoString.fromText(value));
  const second = implementation.HashString128(GoString.fromText(value));
  assertSameDigest(second, first, `determinism for ${JSON.stringify(value)}`);
  const key = digestKey(first);
  assert.equal(digests.has(key), false, `collision for ${JSON.stringify(value)}`);
  digests.add(key);
}

for (const chunks of [
  [""],
  ["a"],
  ["type", "script"],
  ["one:", "two:", "three"],
  [utf8Bytes("Δ"), "compiler", utf8Bytes("🙂")],
  ["\xf0\x9f", "\x99\x82"],
  ["\xf0\x9f", "", "\x99\x82"],
  ["\xff", "x"],
  ["x".repeat(2048), "x".repeat(2049)],
]) {
  const value = chunks.join("");
  const hasher = implementation.New();
  let written = 0;
  for (const chunk of chunks) {
    const [count, error] = implementation.Hasher.WriteString(hasher, GoString.fromText(chunk));
    written += count;
    assert.equal(error, undefined);
  }
  assert.equal(written, value.length);
  assertSameDigest(
    implementation.Hasher.Sum128(hasher),
    implementation.HashString128(GoString.fromText(value)),
    `streaming for ${JSON.stringify(value)}`,
  );
  implementation.Hasher.Reset(hasher);
  assertSameDigest(
    implementation.Hasher.Sum128(hasher),
    implementation.HashString128(GoString.empty),
    `reset for ${JSON.stringify(value)}`,
  );
}

const bytes = Array.from({ length: 257 }, (_, index) => index & 0xff);
const byteSlice = RuntimeSlice.literal(bytes);
const firstByteHasher = implementation.New();
const secondByteHasher = implementation.New();
const [firstByteCount, firstByteError] = implementation.Hasher.Write(
  firstByteHasher,
  byteSlice,
);
const [secondByteCount, secondByteError] = implementation.Hasher.Write(
  secondByteHasher,
  byteSlice,
);
assert.equal(firstByteCount, bytes.length);
assert.equal(secondByteCount, bytes.length);
assert.equal(firstByteError, undefined);
assert.equal(secondByteError, undefined);
assertSameDigest(
  implementation.Hasher.Sum128(firstByteHasher),
  implementation.Hasher.Sum128(secondByteHasher),
  "byte-slice determinism",
);
assertSameDigest(
  implementation.Hasher.Sum128(firstByteHasher),
  implementation.HashString128(GoString.fromText(String.fromCharCode(...bytes))),
  "all-byte string and slice hashing",
);

const unicode = "Δcompiler🙂";
const unicodeHasher = implementation.New();
const [unicodeByteCount, unicodeByteError] = implementation.Hasher.Write(
  unicodeHasher,
  RuntimeSlice.literal([...new TextEncoder().encode(unicode)]),
);
assert.equal(unicodeByteCount, new TextEncoder().encode(unicode).length);
assert.equal(unicodeByteError, undefined);
assertSameDigest(
  implementation.Hasher.Sum128(unicodeHasher),
  implementation.HashString128(GoString.fromText(utf8Bytes(unicode))),
  "string and UTF-8 byte hashing",
);

const projected = implementation.Uint128.Bytes(
  implementation.HashString128(GoString.fromText("canonical-bytes")),
);
assert.equal(projected.length, 16);
const projectedBytes = Array.from(
  { length: 16 },
  (_, index) => projected.get(index),
);
assert.equal(projectedBytes.every((value) => value >= 0 && value <= 255), true);

const wide = implementation.Uint128.$make(0x8000_0000_0000_0000n, 1n);
assert.equal("Bytes" in wide, false);
const wideBytes = implementation.Uint128.Bytes(wide);
assert.deepEqual(
  Array.from({ length: 16 }, (_, index) => wideBytes.get(index)),
  [128, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
);
assertSameDigest(implementation.Uint128.$copy(wide), wide, "wide-word copy");
const assigned = implementation.Uint128.$zero();
const retainedStorage = implementation.Uint128.$storageOf(assigned);
assert.equal(retainedStorage, assigned);
assert.equal(implementation.Uint128.$fromStorage(retainedStorage), assigned);
implementation.Uint128.$assign(assigned, wide);
assert.equal(implementation.Uint128.$storageOf(assigned), retainedStorage);
assert.deepEqual(retainedStorage, { Hi: wide.Hi, Lo: wide.Lo });
const independent = implementation.Uint128.$copy(assigned);
assert.notEqual(independent, assigned);
implementation.Uint128.$assign(assigned, implementation.Uint128.$zero());
assert.deepEqual(retainedStorage, { Hi: 0n, Lo: 0n });
assertSameDigest(independent, wide, "assignment preserves an independent copy");
implementation.Uint128.$assign(independent, independent);
assertSameDigest(independent, wide, "self assignment preserves both words");
const zeroStorage = implementation.Uint128.$zeroStorage();
assert.deepEqual(zeroStorage, { Hi: 0n, Lo: 0n });
assertSameDigest(
  implementation.Uint128.$fromStorage(zeroStorage),
  implementation.Uint128.$zero(),
  "canonical storage zero",
);

console.log(
  `xxh3: ${reference.length} native vectors, ${corpus.length} unique inputs; streaming, reset, and bytes verified`,
);
