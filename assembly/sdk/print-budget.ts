import {
  HeaderSize$int as HEADER_SIZE,
  NodeDataStringIndexMask as INDEX_MASK,
  NodeSize$int as NODE_LEN,
} from "../modules/github.com/microsoft/!type!script/tsc/internal/api/encoder/encoder.js";
import type { TargetAstEncodingLimits } from "./target-api.js";

export const defaultTargetAstEncodingLimits: TargetAstEncodingLimits =
  Object.freeze({
    maximumNodeRows: 2_097_152,
    maximumDepth: 1_024,
    maximumStringCount: 1_048_576,
    maximumStringBytes: 256 * 1024 * 1024,
    maximumSingleStringBytes: 64 * 1024 * 1024,
    maximumExtendedWords: 4_194_304,
    maximumStructuredBytes: 16 * 1024 * 1024,
    maximumEncodedBytes: 512 * 1024 * 1024,
  });

export const TargetAstEncodingError = class extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TargetAstEncodingError";
  }
};

export class TargetAstResourceBudget {
  readonly #limits: TargetAstEncodingLimits;
  #nodeRows = 0;
  #stringCount = 0;
  #stringBytes = 0;
  #extendedWords = 0;
  #structuredBytes = 0;
  #encodedBytes = HEADER_SIZE;

  constructor(limits: TargetAstEncodingLimits) {
    this.#limits = validateLimits(limits);
    this.requireEncodedBytes(this.#encodedBytes);
  }

  reserveNodeRows(count: number): void {
    const next = reserve(
      "target AST node rows",
      this.#nodeRows,
      count,
      this.#limits.maximumNodeRows,
    );
    this.#reserveEncodedBytes(count * NODE_LEN);
    this.#nodeRows = next;
  }

  requireDepth(depth: number): void {
    requireNonNegativeSafeInteger(depth, "target AST depth");
    if (depth > this.#limits.maximumDepth) {
      throw new TargetAstEncodingError(
        `target AST depth ${depth} exceeds limit ${this.#limits.maximumDepth}`,
      );
    }
  }

  reserveString(byteLength: number): void {
    requireNonNegativeSafeInteger(byteLength, "target AST string byte length");
    if (byteLength > this.#limits.maximumSingleStringBytes) {
      throw new TargetAstEncodingError(
        `target AST string size ${byteLength} exceeds per-string limit ${this.#limits.maximumSingleStringBytes}`,
      );
    }
    const stringCount = reserve(
      "target AST strings",
      this.#stringCount,
      1,
      this.#limits.maximumStringCount,
    );
    const stringBytes = reserve(
      "target AST string bytes",
      this.#stringBytes,
      byteLength,
      this.#limits.maximumStringBytes,
    );
    this.#reserveEncodedBytes(2 * Uint32Array.BYTES_PER_ELEMENT + byteLength);
    this.#stringCount = stringCount;
    this.#stringBytes = stringBytes;
  }

  reserveExtendedWords(count: number): void {
    const next = reserve(
      "target AST extended-data words",
      this.#extendedWords,
      count,
      this.#limits.maximumExtendedWords,
    );
    this.#reserveEncodedBytes(count * Uint32Array.BYTES_PER_ELEMENT);
    this.#extendedWords = next;
  }

  reserveStructuredBytes(count: number): void {
    const next = reserve(
      "target AST structured-data bytes",
      this.#structuredBytes,
      count,
      this.#limits.maximumStructuredBytes,
    );
    this.#reserveEncodedBytes(count);
    this.#structuredBytes = next;
  }

  requireEncodedBytes(count: number): void {
    requireNonNegativeSafeInteger(count, "target AST encoded byte length");
    if (count > this.#limits.maximumEncodedBytes) {
      throw new TargetAstEncodingError(
        `target AST encoded size ${count} exceeds limit ${this.#limits.maximumEncodedBytes}`,
      );
    }
  }

  #reserveEncodedBytes(count: number): void {
    this.#encodedBytes = reserve(
      "target AST encoded size",
      this.#encodedBytes,
      count,
      this.#limits.maximumEncodedBytes,
    );
  }
}

function validateLimits(
  limits: TargetAstEncodingLimits,
): TargetAstEncodingLimits {
  const names: readonly (keyof TargetAstEncodingLimits)[] = [
    "maximumNodeRows", "maximumDepth", "maximumStringCount", "maximumStringBytes",
    "maximumSingleStringBytes", "maximumExtendedWords", "maximumStructuredBytes", "maximumEncodedBytes",
  ];
  if (typeof limits !== "object" || limits === null || Array.isArray(limits) ||
      Reflect.ownKeys(limits).length !== names.length) {
    throw new TargetAstEncodingError("target AST encoding limits require exactly the eight limit fields");
  }
  const result = { ...defaultTargetAstEncodingLimits };
  for (const name of names) {
    const descriptor = Object.getOwnPropertyDescriptor(limits, name);
    if (descriptor === undefined || !Object.hasOwn(descriptor, "value") || typeof descriptor.value !== "number" || !descriptor.enumerable) {
      throw new TargetAstEncodingError(`${name} must be an own enumerable data field`);
    }
    const value: number = descriptor.value;
    requireNonNegativeSafeInteger(value, name);
    if (value === 0) {
      throw new TargetAstEncodingError(`${name} must be greater than zero`);
    }
    result[name] = value;
  }
  if (result.maximumEncodedBytes > 0xffff_ffff) {
    throw new TargetAstEncodingError(
      "maximumEncodedBytes exceeds the uint32 wire-offset range",
    );
  }
  const ranges: readonly [keyof TargetAstEncodingLimits, number, string][] = [
    ["maximumNodeRows", Math.floor(0xffff_ffff / NODE_LEN), "uint32 node-table byte range"],
    ["maximumDepth", defaultTargetAstEncodingLimits.maximumDepth, "supported recursive depth"],
    ["maximumStringCount", Math.floor((INDEX_MASK + 1) / 2), "wire string-index range"],
    ["maximumStringBytes", 0xffff_ffff, "uint32 string-table byte range"],
    ["maximumExtendedWords", Math.floor((INDEX_MASK + 1) / Uint32Array.BYTES_PER_ELEMENT), "wire extended-data offset range"],
    ["maximumStructuredBytes", 0xffff_ffff, "uint32 structured-data byte range"],
  ];
  for (const [name, maximum, subject] of ranges) {
    if (result[name] > maximum) {
      throw new TargetAstEncodingError(`${name} exceeds the ${subject} (${maximum})`);
    }
  }
  if (result.maximumSingleStringBytes > result.maximumStringBytes) {
    throw new TargetAstEncodingError("maximumSingleStringBytes exceeds maximumStringBytes");
  }
  return Object.freeze(result);
}

function reserve(
  subject: string,
  current: number,
  count: number,
  limit: number,
): number {
  requireNonNegativeSafeInteger(count, `${subject} reservation`);
  const next = current + count;
  if (!Number.isSafeInteger(next) || next > limit) {
    throw new TargetAstEncodingError(
      `${subject} ${Number.isSafeInteger(next) ? next : "overflow"} exceeds limit ${limit}`,
    );
  }
  return next;
}

function requireNonNegativeSafeInteger(value: number, subject: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TargetAstEncodingError(
      `${subject} must be a non-negative safe integer`,
    );
  }
}
