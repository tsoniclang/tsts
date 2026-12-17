import { GoArray } from "@gotots/runtime/array.js";
import type { GoError } from "@gotots/runtime/interface-value.js";
import { GoPanic } from "@gotots/runtime/panic.js";
import type {
  bool,
  gostring,
  int,
  uint8,
  uint64,
} from "@gotots/runtime/scalars.js";
import type { RuntimeSlice } from "@gotots/runtime/slice.js";
import { allocatePointer, field, loadPointer, struct } from "@tsonic/core/lang.js";
import type { Pointer } from "@tsonic/core/types.js";

const prime1 = 11400714785074694791n;
const prime2 = 14029467366897019727n;
const prime3 = 1609587929392839161n;
const prime4 = 9650029242287828579n;
const prime5 = 2870177450012600261n;
const prime32 = 2654435761n;
const mixer = 0x9fb21c651e98df25n;
const mask32 = 0xffffffffn;

type ByteAt = (index: number) => number;

function at<Value extends number | bigint>(values: ArrayLike<Value>, index: number): Value {
  const value = values[index];
  if (value === undefined) throw new RangeError("XXH3 word outside storage");
  return value;
}

function read32(read: ByteAt, offset: number): number {
  return read(offset) | (read(offset + 1) << 8) |
    (read(offset + 2) << 16) | (read(offset + 3) << 24);
}

function word32(read: ByteAt, offset: number): bigint {
  return BigInt(read32(read, offset) >>> 0);
}

function word(read: ByteAt, offset: number): bigint {
  return word32(read, offset) | (word32(read, offset + 4) << 32n);
}

const secret = [
  0xb8, 0xfe, 0x6c, 0x39, 0x23, 0xa4, 0x4b, 0xbe, 0x7c, 0x01, 0x81, 0x2c, 0xf7, 0x21, 0xad, 0x1c,
  0xde, 0xd4, 0x6d, 0xe9, 0x83, 0x90, 0x97, 0xdb, 0x72, 0x40, 0xa4, 0xa4, 0xb7, 0xb3, 0x67, 0x1f,
  0xcb, 0x79, 0xe6, 0x4e, 0xcc, 0xc0, 0xe5, 0x78, 0x82, 0x5a, 0xd0, 0x7d, 0xcc, 0xff, 0x72, 0x21,
  0xb8, 0x08, 0x46, 0x74, 0xf7, 0x43, 0x24, 0x8e, 0xe0, 0x35, 0x90, 0xe6, 0x81, 0x3a, 0x26, 0x4c,
  0x3c, 0x28, 0x52, 0xbb, 0x91, 0xc3, 0x00, 0xcb, 0x88, 0xd0, 0x65, 0x8b, 0x1b, 0x53, 0x2e, 0xa3,
  0x71, 0x64, 0x48, 0x97, 0xa2, 0x0d, 0xf9, 0x4e, 0x38, 0x19, 0xef, 0x46, 0xa9, 0xde, 0xac, 0xd8,
  0xa8, 0xfa, 0x76, 0x3f, 0xe3, 0x9c, 0x34, 0x3f, 0xf9, 0xdc, 0xbb, 0xc7, 0xc7, 0x0b, 0x4f, 0x1d,
  0x8a, 0x51, 0xe0, 0x4b, 0xcd, 0xb4, 0x59, 0x31, 0xc8, 0x9f, 0x7e, 0xc9, 0xd9, 0x78, 0x73, 0x64,
  0xea, 0xc5, 0xac, 0x83, 0x34, 0xd3, 0xeb, 0xc3, 0xc5, 0x81, 0xa0, 0xff, 0xfa, 0x13, 0x63, 0xeb,
  0x17, 0x0d, 0xdd, 0x51, 0xb7, 0xf0, 0xda, 0x49, 0xd3, 0x16, 0x55, 0x26, 0x29, 0xd4, 0x68, 0x9e,
  0x2b, 0x16, 0xbe, 0x58, 0x7d, 0x47, 0xa1, 0xfc, 0x8f, 0xf8, 0xb8, 0xd1, 0x7a, 0xd0, 0x31, 0xce,
  0x45, 0xcb, 0x3a, 0x8f, 0x95, 0x16, 0x04, 0x28, 0xaf, 0xd7, 0xfb, 0xca, 0xbb, 0x4b, 0x40, 0x7e,
];
const keys = Array.from({ length: secret.length - 7 }, (_, index) =>
  word((position) => at(secret, position), index),
);
const tinyLowMask = (at(keys, 0) ^ at(keys, 4)) & mask32;
const tinyHighMask = (at(keys, 8) ^ at(keys, 12)) & mask32;
const short64Mask = at(keys, 8) ^ at(keys, 16);
const short128Mask = at(keys, 16) ^ at(keys, 24);
const left64Mask = at(keys, 24) ^ at(keys, 32);
const right64Mask = at(keys, 40) ^ at(keys, 48);
const left128Mask = at(keys, 32) ^ at(keys, 40);
const right128Mask = at(keys, 48) ^ at(keys, 56);

function wrap(value: bigint): bigint {
  return BigInt.asUintN(64, value);
}

function reverse32(value: number): number {
  return ((value << 24) | ((value & 0xff00) << 8) |
    ((value >>> 8) & 0xff00) | (value >>> 24)) >>> 0;
}

function reverse(value: bigint): bigint {
  const low = reverse32(Number(value & mask32));
  const high = reverse32(Number(value >> 32n));
  return (BigInt(low) << 32n) | BigInt(high);
}

function fold(left: bigint, right: bigint): bigint {
  const product = left * right;
  return wrap(product) ^ (product >> 64n);
}

const radix = 0x1_0000_0000;

function lowWord(value: bigint): number {
  return Number(value & mask32);
}

function highWord(value: bigint): number {
  return lowWord(value >> 32n);
}

const prime1Low = lowWord(prime1);
const prime1High = highWord(prime1);
const prime2Low = lowWord(prime2);
const prime2High = highWord(prime2);
const prime4Low = lowWord(prime4);
const prime4High = highWord(prime4);
const leftMaskLow = lowWord(left128Mask);
const leftMaskHigh = highWord(left128Mask);
const rightMaskLow = lowWord(right128Mask);
const rightMaskHigh = highWord(right128Mask);
const secretWords = keys.map(lowWord);

function multiplyHigh(left: number, right: number): number {
  const leftHigh = left >>> 16;
  const rightHigh = right >>> 16;
  const carry = (left & 0xffff) * rightHigh + leftHigh * (right & 0xffff) +
    (((left & 0xffff) * (right & 0xffff)) >>> 16);
  return leftHigh * rightHigh + Math.floor(carry / 0x10000);
}

function productHighWord(low: number, high: number, factorLow: number, factorHigh: number): number {
  return (multiplyHigh(low, factorLow) + Math.imul(high, factorLow) + Math.imul(low, factorHigh)) | 0;
}

interface WideProduct {
  readonly word0: number;
  readonly word1: number;
  readonly word2: number;
  readonly word3: number;
}

function multiplyWide(low: number, high: number, factorLow: number, factorHigh: number): WideProduct {
  const middle = multiplyHigh(low, factorLow) + (Math.imul(high, factorLow) >>> 0) + (Math.imul(low, factorHigh) >>> 0);
  const upper = multiplyHigh(high, factorLow) + multiplyHigh(low, factorHigh) +
    (Math.imul(high, factorHigh) >>> 0) + Math.floor(middle / radix);
  return {
    word0: Math.imul(low, factorLow),
    word1: middle | 0,
    word2: upper | 0,
    word3: (multiplyHigh(high, factorHigh) + Math.floor(upper / radix)) | 0,
  };
}

function finishWords(low: number, high: number): bigint {
  const input = low ^ (high >>> 5);
  const top = productHighWord(input, high, 0x9e3779f9, 0x16566791);
  return (BigInt(top >>> 0) << 32n) | BigInt((Math.imul(input, 0x9e3779f9) ^ top) >>> 0);
}

function finish(value: bigint): bigint {
  return finishWords(lowWord(value), highWord(value));
}

function finishSmall(value: bigint): bigint {
  const first = wrap(value * prime2);
  const second = wrap((first ^ (first >> 29n)) * prime3);
  return second ^ (second >> 32n);
}

function tinyInput(read: ByteAt, length: number): number {
  return ((read(length >> 1) << 24) | (read(0) << 16) |
    (length << 8) | read(length - 1)) >>> 0;
}

function tinyLow(input: number): bigint {
  return finishSmall(BigInt(input) ^ tinyLowMask);
}

function tinyDigest(read: ByteAt, length: number): Uint128 {
  if (length === 0) return Uint128.$make(0x99aa06d3014798d8n, 0x6001c324468d497fn);
  if (length <= 3) {
    const input = tinyInput(read, length);
    const reversed = reverse32(input);
    const high = ((reversed << 13) | (reversed >>> 19)) >>> 0;
    return Uint128.$make(finishSmall(BigInt(high) ^ tinyHighMask), tinyLow(input));
  }
  if (length <= 8) {
    const input = word32(read, 0) | (word32(read, length - 4) << 32n);
    const product = (input ^ short128Mask) * (prime1 + BigInt(length * 4));
    const high = wrap((product >> 64n) + (product << 1n));
    const low = wrap(product) ^ (high >> 3n);
    const mixed = wrap((low ^ (low >> 35n)) * mixer);
    return Uint128.$make(finish(high), mixed ^ (mixed >> 28n));
  }
  const endLow = read32(read, length - 8);
  const endHigh = read32(read, length - 4);
  const product = multiplyWide(
    read32(read, 0) ^ endLow ^ leftMaskLow, read32(read, 4) ^ endHigh ^ leftMaskHigh,
    prime1Low, prime1High,
  );
  const keyedLow = endLow ^ rightMaskLow;
  const keyedHigh = endHigh ^ rightMaskHigh;
  const sumLow = (product.word2 >>> 0) + (Math.imul(keyedLow, 2246822519) >>> 0);
  const sumHigh = product.word3 + keyedHigh + multiplyHigh(keyedLow, 2246822519) + (sumLow >= radix ? 1 : 0);
  const scaled = multiplyWide(
    product.word0 ^ reverse32(sumHigh), (product.word1 + ((length - 1) << 22)) ^ reverse32(sumLow),
    prime2Low, prime2High,
  );
  const lower = (scaled.word2 >>> 0) + (Math.imul(sumLow, prime2Low) >>> 0);
  const upper = scaled.word3 + productHighWord(sumLow, sumHigh, prime2Low, prime2High) + (lower >= radix ? 1 : 0);
  return Uint128.$make(finishWords(lower, upper), finishWords(scaled.word0, scaled.word1));
}

function pair(read: ByteAt, offset: number, key: number): bigint {
  return fold(word(read, offset) ^ at(keys, key), word(read, offset + 8) ^ at(keys, key + 8));
}

function middleDigest(read: ByteAt, length: number): Uint128 {
  let low0 = Math.imul(length, prime1Low);
  let low1 = productHighWord(length, 0, prime1Low, prime1High);
  let high0 = 0;
  let high1 = 0;

  function mix(left: number, right: number, key: number): void {
    const firstLow = read32(read, left);
    const firstHigh = read32(read, left + 4);
    const secondLow = read32(read, left + 8);
    const secondHigh = read32(read, left + 12);
    const thirdLow = read32(read, right);
    const thirdHigh = read32(read, right + 4);
    const fourthLow = read32(read, right + 8);
    const fourthHigh = read32(read, right + 12);
    const first = multiplyWide(
      firstLow ^ at(secretWords, key), firstHigh ^ at(secretWords, key + 4),
      secondLow ^ at(secretWords, key + 8), secondHigh ^ at(secretWords, key + 12),
    );
    const second = multiplyWide(
      thirdLow ^ at(secretWords, key + 16), thirdHigh ^ at(secretWords, key + 20),
      fourthLow ^ at(secretWords, key + 24), fourthHigh ^ at(secretWords, key + 28),
    );
    const leftSum = (firstLow >>> 0) + (secondLow >>> 0);
    const rightSum = (thirdLow >>> 0) + (fourthLow >>> 0);
    const lower = (low0 >>> 0) + ((first.word0 ^ first.word2) >>> 0);
    const upper = (high0 >>> 0) + ((second.word0 ^ second.word2) >>> 0);
    low0 = lower ^ rightSum;
    low1 = (low1 + (first.word1 ^ first.word3) + (lower >= radix ? 1 : 0)) ^
      (thirdHigh + fourthHigh + (rightSum >= radix ? 1 : 0));
    high0 = upper ^ leftSum;
    high1 = (high1 + (second.word1 ^ second.word3) + (upper >= radix ? 1 : 0)) ^
      (firstHigh + secondHigh + (leftSum >= radix ? 1 : 0));
  }

  if (length <= 128) {
    for (let offset = ((length - 1) >> 5) * 16; offset >= 0; offset -= 16) {
      mix(offset, length - offset - 16, offset * 2);
    }
  } else {
    for (let offset = 0; offset < 128; offset += 32) mix(offset, offset + 16, offset);
    const low = finishWords(low0, low1);
    const high = finishWords(high0, high1);
    low0 = lowWord(low) | 0;
    low1 = highWord(low) | 0;
    high0 = lowWord(high) | 0;
    high1 = highWord(high) | 0;
    for (let offset = 128; offset + 32 <= length; offset += 32) mix(offset, offset + 16, offset - 125);
    mix(length - 16, length - 32, 103);
  }

  const sum = (low0 >>> 0) + (high0 >>> 0);
  const lower = (Math.imul(low0, prime1Low) >>> 0) + (Math.imul(high0, prime4Low) >>> 0) +
    (Math.imul(length, prime2Low) >>> 0);
  const upper = productHighWord(low0, low1, prime1Low, prime1High) +
    productHighWord(high0, high1, prime4Low, prime4High) +
    productHighWord(length, 0, prime2Low, prime2High) + Math.floor(lower / radix);
  return Uint128.$make(
    wrap(-finishWords(lower, upper)),
    finishWords(sum, low1 + high1 + (sum >= radix ? 1 : 0)),
  );
}

function short64(read: ByteAt, length: number): bigint {
  if (length === 0) return 0x2d06800538d394c2n;
  if (length <= 3) return tinyLow(tinyInput(read, length));
  if (length <= 8) {
    const input = (word32(read, 0) << 32n) | word32(read, length - 4);
    const keyed = input ^ short64Mask;
    const rotated = keyed ^ (keyed << 49n) ^ (keyed >> 15n) ^ (keyed << 24n) ^ (keyed >> 40n);
    const first = wrap(rotated * mixer);
    const second = wrap((first ^ ((first >> 35n) + BigInt(length))) * mixer);
    return second ^ (second >> 28n);
  }
  if (length <= 16) {
    const left = word(read, 0) ^ left64Mask;
    const right = word(read, length - 8) ^ right64Mask;
    return finish(BigInt(length) + reverse(left) + right + fold(left, right));
  }
  let sum = BigInt(length) * prime1;
  if (length <= 128) {
    for (let offset = 0; offset * 2 < length; offset += 16) {
      sum += pair(read, offset, offset * 2) + pair(read, length - offset - 16, offset * 2 + 16);
    }
  } else {
    for (let offset = 0; offset < 128; offset += 16) sum += pair(read, offset, offset);
    sum = finish(sum);
    for (let offset = 128; offset + 16 <= length; offset += 16) sum += pair(read, offset, offset - 125);
    sum += pair(read, length - 16, 119);
  }
  return finish(sum);
}

function initialLanes(): bigint[] {
  return [3266489917n, prime1, prime2, prime3, prime4, 2246822519n, prime5, prime32];
}

function stripe(lanes: bigint[], read: ByteAt, start: number, key: number): void {
  for (let lane = 0; lane < 8; lane++) {
    const value = word(read, start + 8 * lane);
    const keyed = value ^ at(keys, key + 8 * lane);
    lanes[lane ^ 1] = wrap(at(lanes, lane ^ 1) + value);
    lanes[lane] = wrap(at(lanes, lane) + (keyed & mask32) * (keyed >> 32n));
  }
}

function accumulate(lanes: bigint[], read: ByteAt, start: number, processed: number): void {
  const key = (processed % 1024) / 8;
  stripe(lanes, read, start, key);
  if (key === 120) {
    for (let lane = 0; lane < 8; lane++) {
      const value = at(lanes, lane);
      lanes[lane] = wrap((value ^ (value >> 47n) ^ at(keys, 128 + lane * 8)) * prime32);
    }
  }
}

function merge(lanes: bigint[], key: number, initial: bigint): bigint {
  let sum = initial;
  for (let lane = 0; lane < 8; lane += 2) {
    sum += fold(at(lanes, lane) ^ at(keys, key + lane * 8), at(lanes, lane + 1) ^ at(keys, key + lane * 8 + 8));
  }
  return finish(sum);
}

function digest(read: ByteAt, length: number, prefix?: HashState): Uint128 {
  if (length <= 16) return tinyDigest(read, length);
  if (length <= 240) return middleDigest(read, length);
  const lanes = prefix?.lanes.slice() ?? initialLanes();
  const processed = prefix?.processed ?? 0;
  const available = length - processed;
  for (let offset = 0; offset + 64 < available; offset += 64) {
    accumulate(lanes, read, offset, processed + offset);
  }
  stripe(lanes, read, available - 64, 121);
  return Uint128.$make(
    merge(lanes, 117, ~(BigInt(length) * prime2)),
    merge(lanes, 11, BigInt(length) * prime1),
  );
}

class HashState {
  readonly tail = new Uint8Array(256);
  readonly lanes = initialLanes();
  processed = 0;
  length = 0;

  assign(source: HashState): void {
    this.tail.set(source.tail);
    for (let lane = 0; lane < 8; lane++) this.lanes[lane] = at(source.lanes, lane);
    this.processed = source.processed;
    this.length = source.length;
  }

  append(read: ByteAt, count: number): void {
    let used = this.length - this.processed;
    for (let index = 0; index < count; index++) {
      if (used === this.tail.length) {
        for (let offset = 0; offset < 192; offset += 64) {
          accumulate(this.lanes, (position) => at(this.tail, position), offset, this.processed);
          this.processed += 64;
        }
        this.tail.copyWithin(0, 192);
        used = 64;
      }
      this.tail[used++] = read(index);
    }
    this.length += count;
  }
}

function avalanche(input: number): number {
  let value = input >>> 0;
  value ^= value >>> 16;
  value = Math.imul(value, 0x7feb352d) >>> 0;
  value ^= value >>> 15;
  value = Math.imul(value, 0x846ca68b) >>> 0;
  return (value ^ (value >>> 16)) >>> 0;
}

function encodeWord(value: uint64): number[] {
  const result = new Array<number>(8);
  let remaining = BigInt.asUintN(64, value);
  for (let index = 7; index >= 0; index--) {
    result[index] = Number(remaining & 0xffn);
    remaining >>= 8n;
  }
  return result;
}

export const Uint128$Storage: {
  Hi: uint64;
  Lo: uint64;
} = struct({
  Hi: field<uint64>(),
  Lo: field<uint64>(),
});
export type Uint128$Storage = typeof Uint128$Storage;

export class Uint128 {
  declare private readonly $goType?: void;
  declare Hi: uint64;
  declare Lo: uint64;

  private constructor() {}

  public static $make(hi: uint64, lo: uint64): Uint128 {
    return { Hi: hi, Lo: lo };
  }

  public static $storageOf(source: Uint128): Uint128$Storage {
    return source;
  }

  public static $fromStorage(source: Uint128$Storage): Uint128 {
    return source;
  }

  public static $zeroStorage(): Uint128$Storage {
    return { Hi: 0n, Lo: 0n };
  }

  public static $zero(): Uint128 {
    return Uint128.$make(0n, 0n);
  }

  public static $copy(source: Uint128): Uint128 {
    return Uint128.$make(source.Hi, source.Lo);
  }

  static $assign(target: Uint128, source: Uint128): void {
    target.Hi = source.Hi;
    target.Lo = source.Lo;
  }

  public static $equal(left: Uint128, right: Uint128): bool {
    return left.Hi === right.Hi && left.Lo === right.Lo;
  }

  public static $hash(source: Uint128): number {
    const high = BigInt.asUintN(64, source.Hi);
    const low = BigInt.asUintN(64, source.Lo);
    return avalanche(
      Number(high & 0xffff_ffffn) ^
        Number((high >> 32n) & 0xffff_ffffn) ^
        Number(low & 0xffff_ffffn) ^
        Number((low >> 32n) & 0xffff_ffffn),
    );
  }

  public static Bytes(source: Uint128): GoArray<uint8, 16> {
    const values = [...encodeWord(source.Hi), ...encodeWord(source.Lo)];
    return GoArray.literal<uint8, 16>(
      16,
      0,
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
      values,
    );
  }
}

export class Hasher {
  declare private readonly $goType: void;

  private constructor(private readonly $storage: HashState) {}

  public static $zero(): Hasher {
    return new Hasher(new HashState());
  }

  public static $copy(source: Hasher): Hasher {
    const target = Hasher.$zero();
    Hasher.$assign(target, source);
    return target;
  }

  public static $assign(target: Hasher, source: Hasher): void {
    target.$storage.assign(source.$storage);
  }

  private static state(hasher: Pointer<Hasher> | undefined): HashState {
    return loadPointer(hasher ?? GoPanic.nilPointer()).$storage;
  }

  public static Reset(
    hasher: Pointer<Hasher> | undefined,
  ): void {
    Hasher.state(hasher).assign(new HashState());
  }

  public static Sum128(
    hasher: Pointer<Hasher> | undefined,
  ): Uint128 {
    const state = Hasher.state(hasher);
    return digest((index) => at(state.tail, index), state.length, state);
  }

  public static Sum64(
    hasher: Pointer<Hasher> | undefined,
  ): uint64 {
    const state = Hasher.state(hasher);
    const read = (index: number): number => at(state.tail, index);
    return state.length <= 240 ? short64(read, state.length) : digest(read, state.length, state).Lo;
  }

  public static Write(
    hasher: Pointer<Hasher> | undefined,
    value: RuntimeSlice<uint8>,
  ): [int, GoError | undefined] {
    Hasher.state(hasher).append((index) => value.get(index), value.length);
    return [value.length, undefined];
  }

  public static WriteString(
    hasher: Pointer<Hasher> | undefined,
    value: gostring,
  ): [int, GoError | undefined] {
    const bytes = value.text();
    Hasher.state(hasher).append((index) => bytes.charCodeAt(index), bytes.length);
    return [bytes.length, undefined];
  }
}

export function $initialize(): void {}

export function Hash128(value: RuntimeSlice<uint8>): Uint128 {
  return digest((index) => value.get(index), value.length);
}

export function HashString128(value: gostring): Uint128 {
  const bytes = value.text();
  return digest((index) => bytes.charCodeAt(index), bytes.length);
}

export function New(): Pointer<Hasher> | undefined {
  return allocatePointer(Hasher.$zero());
}
