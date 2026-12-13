import { GoArray } from "@gotots/runtime/array.js";
import type { gostring, int, int64, uint, uint8, uint16, uint32, uint64 } from "@gotots/runtime/scalars.js";
import type { RuntimeSlice } from "@gotots/runtime/slice.js";
import type {
  $goInterface$Interface_Method_Error_void_to_string as GoInterface,
} from "../../../../../support/interface-contracts.js";
import { $goInterfaceAdapter$Named_syscall$Errno } from "../../../../../support/interface-adapters/packages/syscall.js";
import { Errno } from "@gotots/gostdlib/syscall.js";
import { allocatePointer, loadPointer } from "@tsonic/core/lang.js";
import type { Pointer } from "@tsonic/core/types.js";

type GoFailure = GoInterface | undefined;

interface NodeStat {
  readonly dev: bigint;
  readonly ino: bigint;
  readonly nlink: bigint;
  readonly mode: bigint;
  readonly uid: bigint;
  readonly gid: bigint;
  readonly rdev: bigint;
  readonly size: bigint;
  readonly blksize: bigint;
  readonly blocks: bigint;
  readonly atimeNs: bigint;
  readonly mtimeNs: bigint;
  readonly ctimeNs: bigint;
}

interface FileSystem {
  openSync(path: Uint8Array, flags: number, permissions: number): number;
  closeSync(fd: number): void;
  readlinkSync(path: Uint8Array, options: { encoding: "buffer" }): Uint8Array;
  statSync(path: Uint8Array, options: { bigint: true }): NodeStat;
}

declare const process: { getBuiltinModule(name: "node:fs"): FileSystem };
const files = process.getBuiltinModule("node:fs");

function pathBytes(path: gostring): Uint8Array {
  const bytes = path.text();
  const result = new Uint8Array(bytes.length);
  for (let index = 0; index < bytes.length; index++) result[index] = bytes.charCodeAt(index);
  return result;
}

function errnoFailure(value: bigint): GoInterface {
  return new $goInterfaceAdapter$Named_syscall$Errno(new Errno(value));
}

function systemFailure(failure: unknown): GoInterface {
  if (failure instanceof Error && "errno" in failure &&
      typeof failure.errno === "number" && failure.errno < 0) {
    return errnoFailure(BigInt(-failure.errno));
  }
  throw failure;
}

type Winsize$Storage = {
  Row: uint16;
  Col: uint16;
  Xpixel: uint16;
  Ypixel: uint16;
};

export class Winsize {
  private constructor(private readonly storage: Winsize$Storage) {}

  static $make(row: uint16, col: uint16, xpixel: uint16, ypixel: uint16): Winsize {
    return new Winsize({ Row: row, Col: col, Xpixel: xpixel, Ypixel: ypixel });
  }

  static $storageOf(source: Winsize): Winsize$Storage { return source.storage; }
  static $fromStorage(storage: Winsize$Storage): Winsize { return new Winsize(storage); }
  static $zero(): Winsize { return Winsize.$make(0, 0, 0, 0); }
  get Row(): uint16 { return this.storage.Row; }
  set Row(value: uint16) { this.storage.Row = value; }
  get Col(): uint16 { return this.storage.Col; }
  set Col(value: uint16) { this.storage.Col = value; }
  get Xpixel(): uint16 { return this.storage.Xpixel; }
  set Xpixel(value: uint16) { this.storage.Xpixel = value; }
  get Ypixel(): uint16 { return this.storage.Ypixel; }
  set Ypixel(value: uint16) { this.storage.Ypixel = value; }
}

type Timespec$Storage = {
  Sec: int64;
  Nsec: int64;
};

export class Timespec {
  private constructor(private readonly storage: Timespec$Storage) {}
  static $make(sec: int64, nsec: int64): Timespec { return new Timespec({ Sec: sec, Nsec: nsec }); }
  static $storageOf(source: Timespec): Timespec$Storage { return source.storage; }
  static $fromStorage(storage: Timespec$Storage): Timespec { return new Timespec(storage); }
  static $zero(): Timespec { return Timespec.$make(0n, 0n); }
  get Sec(): int64 { return this.storage.Sec; }
  set Sec(value: int64) { this.storage.Sec = value; }
  get Nsec(): int64 { return this.storage.Nsec; }
  set Nsec(value: int64) { this.storage.Nsec = value; }
}

type Stat_t$Storage = {
  Dev: uint64;
  Ino: uint64;
  Nlink: uint64;
  Mode: uint32;
  Uid: uint32;
  Gid: uint32;
  Rdev: uint64;
  Size: int64;
  Blksize: int64;
  Blocks: int64;
  Atim: Timespec$Storage;
  Mtim: Timespec$Storage;
  Ctim: Timespec$Storage;
};

export class Stat_t {
  private constructor(private readonly storage: Stat_t$Storage) {}

  static $make(
    dev: uint64,
    ino: uint64,
    nlink: uint64,
    mode: uint32,
    uid: uint32,
    gid: uint32,
    rdev: uint64,
    size: int64,
    blockSize: int64,
    blocks: int64,
    accessTime: Timespec,
    modificationTime: Timespec,
    changeTime: Timespec,
  ): Stat_t {
    return new Stat_t({
      Dev: dev,
      Ino: ino,
      Nlink: nlink,
      Mode: mode,
      Uid: uid,
      Gid: gid,
      Rdev: rdev,
      Size: size,
      Blksize: blockSize,
      Blocks: blocks,
      Atim: Timespec.$storageOf(accessTime),
      Mtim: Timespec.$storageOf(modificationTime),
      Ctim: Timespec.$storageOf(changeTime),
    });
  }

  static $storageOf(source: Stat_t): Stat_t$Storage { return source.storage; }
  static $fromStorage(storage: Stat_t$Storage): Stat_t { return new Stat_t(storage); }
  static $zero(): Stat_t {
    return Stat_t.$make(0n, 0n, 0n, 0, 0, 0, 0n, 0n, 0n, 0n, Timespec.$zero(), Timespec.$zero(), Timespec.$zero());
  }

  get Dev(): uint64 { return this.storage.Dev; }
  set Dev(value: uint64) { this.storage.Dev = value; }
  get Ino(): uint64 { return this.storage.Ino; }
  set Ino(value: uint64) { this.storage.Ino = value; }
  get Nlink(): uint64 { return this.storage.Nlink; }
  set Nlink(value: uint64) { this.storage.Nlink = value; }
  get Mode(): uint32 { return this.storage.Mode; }
  set Mode(value: uint32) { this.storage.Mode = value; }
  get Uid(): uint32 { return this.storage.Uid; }
  set Uid(value: uint32) { this.storage.Uid = value; }
  get Gid(): uint32 { return this.storage.Gid; }
  set Gid(value: uint32) { this.storage.Gid = value; }
  get Rdev(): uint64 { return this.storage.Rdev; }
  set Rdev(value: uint64) { this.storage.Rdev = value; }
  get Size(): int64 { return this.storage.Size; }
  set Size(value: int64) { this.storage.Size = value; }
  get Blksize(): int64 { return this.storage.Blksize; }
  set Blksize(value: int64) { this.storage.Blksize = value; }
  get Blocks(): int64 { return this.storage.Blocks; }
  set Blocks(value: int64) { this.storage.Blocks = value; }
  get Atim(): Timespec { return Timespec.$fromStorage(this.storage.Atim); }
  set Atim(value: Timespec) { this.storage.Atim = Timespec.$storageOf(value); }
  get Mtim(): Timespec { return Timespec.$fromStorage(this.storage.Mtim); }
  set Mtim(value: Timespec) { this.storage.Mtim = Timespec.$storageOf(value); }
  get Ctim(): Timespec { return Timespec.$fromStorage(this.storage.Ctim); }
  set Ctim(value: Timespec) { this.storage.Ctim = Timespec.$storageOf(value); }
}

type Termios$Storage = {
  Iflag: uint32;
  Oflag: uint32;
  Cflag: uint32;
  Lflag: uint32;
  Line: uint8;
  Cc: GoArray<uint8, 19>;
  Ispeed: uint32;
  Ospeed: uint32;
};

export class Termios {
  private constructor(private readonly storage: Termios$Storage) {}
  static $make(
    inputFlags: uint32,
    outputFlags: uint32,
    controlFlags: uint32,
    localFlags: uint32,
    line: uint8,
    controlCharacters: GoArray<uint8, 19>,
    inputSpeed: uint32,
    outputSpeed: uint32,
  ): Termios {
    return new Termios({
      Iflag: inputFlags,
      Oflag: outputFlags,
      Cflag: controlFlags,
      Lflag: localFlags,
      Line: line,
      Cc: controlCharacters,
      Ispeed: inputSpeed,
      Ospeed: outputSpeed,
    });
  }
  static $storageOf(source: Termios): Termios$Storage { return source.storage; }
  static $fromStorage(storage: Termios$Storage): Termios { return new Termios(storage); }
  static $zero(): Termios { return Termios.$make(0, 0, 0, 0, 0, GoArray.zero<uint8, 19>(19, 0), 0, 0); }
  get Iflag(): uint32 { return this.storage.Iflag; }
  set Iflag(value: uint32) { this.storage.Iflag = value; }
  get Oflag(): uint32 { return this.storage.Oflag; }
  set Oflag(value: uint32) { this.storage.Oflag = value; }
  get Cflag(): uint32 { return this.storage.Cflag; }
  set Cflag(value: uint32) { this.storage.Cflag = value; }
  get Lflag(): uint32 { return this.storage.Lflag; }
  set Lflag(value: uint32) { this.storage.Lflag = value; }
  get Line(): uint8 { return this.storage.Line; }
  set Line(value: uint8) { this.storage.Line = value; }
  get Cc(): GoArray<uint8, 19> { return this.storage.Cc; }
  set Cc(value: GoArray<uint8, 19>) { this.storage.Cc = value; }
  get Ispeed(): uint32 { return this.storage.Ispeed; }
  set Ispeed(value: uint32) { this.storage.Ispeed = value; }
  get Ospeed(): uint32 { return this.storage.Ospeed; }
  set Ospeed(value: uint32) { this.storage.Ospeed = value; }
}

export const TIOCGWINSZ$uint: uint = 21_523;

export function $initialize(): void {}

export function Open(path: gostring, flags: int, permissions: uint32): [int, GoFailure] {
  if (path.text().includes("\0")) return [0, errnoFailure(22n)];
  try {
    return [files.openSync(pathBytes(path), flags, permissions), undefined];
  } catch (failure) {
    return [-1, systemFailure(failure)];
  }
}

export function Close(descriptor: int): GoFailure {
  try {
    files.closeSync(descriptor);
    return undefined;
  } catch (failure) {
    return systemFailure(failure);
  }
}

export function Readlink(path: gostring, buffer: RuntimeSlice<uint8>): [int, GoFailure] {
  if (path.text().includes("\0")) return [0, errnoFailure(22n)];
  if (buffer.length === 0) return [-1, errnoFailure(22n)];
  let bytes: Uint8Array;
  try {
    bytes = files.readlinkSync(pathBytes(path), { encoding: "buffer" });
  } catch (failure) {
    return [-1, systemFailure(failure)];
  }
  const count = Math.min(bytes.length, buffer.length);
  for (const [index, value] of bytes.subarray(0, count).entries()) buffer.set(index, value);
  return [count, undefined];
}

function setTime(target: Timespec, nanos: bigint): void {
  const remainder = nanos % 1_000_000_000n;
  target.Nsec = remainder < 0n ? remainder + 1_000_000_000n : remainder;
  target.Sec = (nanos - target.Nsec) / 1_000_000_000n;
}

export function Stat(path: gostring, target: Pointer<Stat_t> | undefined): GoFailure {
  if (path.text().includes("\0")) return errnoFailure(22n);
  let info: NodeStat;
  try {
    info = files.statSync(pathBytes(path), { bigint: true });
  } catch (failure) {
    return systemFailure(failure);
  }
  if (target === undefined) return errnoFailure(14n);
  const result = loadPointer(target);
  result.Dev = BigInt.asUintN(64, info.dev);
  result.Ino = BigInt.asUintN(64, info.ino);
  result.Nlink = info.nlink;
  result.Mode = Number(info.mode);
  result.Uid = Number(info.uid);
  result.Gid = Number(info.gid);
  result.Rdev = BigInt.asUintN(64, info.rdev);
  result.Size = info.size;
  result.Blksize = info.blksize;
  result.Blocks = info.blocks;
  setTime(result.Atim, info.atimeNs);
  setTime(result.Mtim, info.mtimeNs);
  setTime(result.Ctim, info.ctimeNs);
  return undefined;
}

export function IoctlGetWinsize(
  _descriptor: int,
  _request: uint,
): [Pointer<Winsize> | undefined, GoFailure] {
  return [allocatePointer(Winsize.$zero()), errnoFailure(25n)];
}

export function IoctlGetTermios(
  _descriptor: int,
  _request: uint,
): [Pointer<Termios> | undefined, GoFailure] {
  return [allocatePointer(Termios.$zero()), errnoFailure(25n)];
}
