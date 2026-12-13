declare module "@gotots/runtime/string-value.js" {
  export class GoString {
    private constructor();
    private readonly backing: object;
    static readonly empty: GoString;
    static fromText(bytes: string): GoString;
    text(): string;
    read(index: number | bigint): number;
    sourceLength(): number | bigint;
    slice(low: number | bigint, high?: number | bigint): GoString;
  }
}

declare module "@gotots/runtime/array.js" {
  export class GoArray<T, N extends number> {
    static zero<T, N extends number>(length: N, zero: T): GoArray<T, N>;
    get(index: number): T;
    set(index: number, value: T): void;
    copy(): GoArray<T, N>;
  }
}

declare module "@gotots/runtime/interface-value.js" {
  export abstract class GoInterfaceValue {
    abstract readonly $go$type: { readonly comparable: boolean };
    abstract readonly $go$methods: ReadonlySet<object>;
    abstract readonly $go$formatString: boolean;
    abstract $go$implements(contract: readonly object[]): boolean;
    abstract $go$equal(other: GoInterfaceValue): boolean;
    abstract $go$hash(): number;
    abstract $go$format(
      verb: string,
      flags: string,
      precision: number | undefined,
    ): string;
  }

  export interface GoError extends GoInterfaceValue {
    Error(): import("@gotots/runtime/string-value.js").GoString;
  }
}

declare module "@gotots/runtime/panic.js" {
  export class GoPanic {
    static raiseRuntime(message: string): never;
  }
}

declare module "@gotots/runtime/scalars.js" {
  export type gostring = import("@gotots/runtime/string-value.js").GoString;
  export type int = number;
  export type int8 = number;
  export type int16 = number;
  export type int32 = number;
  export type int64 = bigint;
  export type uint = number;
  export type uint8 = number;
  export type uint16 = number;
  export type uint32 = number;
  export type uint64 = bigint;
  export type uintptr = number;
}

declare module "@gotots/runtime/slice.js" {

  export class RuntimeSlice<T> {
    readonly length: number;
    static make<T>(length: number | bigint, capacity: number | bigint | null, zero: T): RuntimeSlice<T>;
    static nil<T>(): RuntimeSlice<T>;
    get(index: number | bigint): T;
    set(index: number | bigint, value: T): void;
  }
}

declare module "@gotots/gostdlib/syscall.js" {
  export class Errno {
    readonly value: bigint;
    constructor(value: bigint);
    Error(): import("@gotots/runtime/string-value.js").GoString;
  }
}
