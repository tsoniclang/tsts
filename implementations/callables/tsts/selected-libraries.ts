import { goInterfaceNonNil } from "@gotots/runtime/interface.js";
import { GoPanic } from "@gotots/runtime/panic.js";
import type { int } from "@gotots/runtime/scalars.js";
import type { RuntimeSlice } from "@gotots/runtime/slice.js";
import { GoString } from "@gotots/runtime/string-value.js";
import { loadPointer } from "@tsonic/core/lang.js";
import type { Pointer } from "@tsonic/core/types.js";
import { SourceFile } from "../../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";
import { fileLoader, type LibFile } from "../../modules/github.com/microsoft/!type!script/tsc/internal/compiler/fileloader.js";
import { filesParser, type parseTask } from "../../modules/github.com/microsoft/!type!script/tsc/internal/compiler/filesparser.js";
import type { ParsedCommandLine } from "../../modules/github.com/microsoft/!type!script/tsc/internal/tsoptions/parsedcommandline.js";
import { CaseSensitivity_PathKey } from "../../modules/github.com/microsoft/!type!script/tsc/internal/tspath/path.js";
import type { RootedFilePath } from "../../modules/github.com/microsoft/!type!script/tsc/internal/tspath/rooted_path.js";
import { $state } from "../../packages/github.com/microsoft/!type!script/tsc/internal/tsoptions/state.js";
import type {
  $goInterface$Interface_Method_context$Deadline_void_to_Named_time$Time_bool_Method_context$Done_void_to_ReceiveChannelOf_Struct_void_Method_context$Err_void_to_Named_error_Method_context$Value_Interface_void_to_Interface_void as Context,
} from "../../support/interface-contracts.js";

type Loader = Pointer<fileLoader> | undefined;
type Tasks = RuntimeSlice<Pointer<parseTask> | undefined>;

export interface LibrarySelection {
  readonly files: ReadonlyMap<string, RootedFilePath>;
  readonly priorities: Map<string, int>;
}

export type LibraryConfig = ParsedCommandLine & { tstsLibraries?: LibrarySelection };

function selection(loader: fileLoader): LibrarySelection | undefined {
  const config: LibraryConfig = loadPointer(loader.opts.Config ?? GoPanic.nilPointer());
  return config.tstsLibraries;
}

function priority(name: string): int {
  if (name === "lib.d.ts" || name === "lib.es6.d.ts") return 0;
  const stem = name.startsWith("lib.") ? name.slice(4) : name;
  const library = stem.endsWith(".d.ts") ? stem.slice(0, -5) : stem;
  const names = $state.Libs;
  for (let index = 0; index < names.length; index++) {
    if (names.get(index).text() === library) return index + 1;
  }
  return names.length + 2;
}

function bindLibraries(owner: Loader, tasks: Tasks, libraries: LibrarySelection): void {
  const loader = loadPointer(owner ?? GoPanic.nilPointer());
  const references = new Map<string, Pointer<LibFile>>();
  for (const [name, path] of libraries.files) {
    const reference = fileLoader.pathForLibFile(owner, GoString.fromText(name)) ?? GoPanic.nilPointer();
    const record = loadPointer(reference);
    record.path = path;
    record.pathKey = CaseSensitivity_PathKey(loader.caseSensitivity, path.AsPath());
    const key = record.pathKey.$value.text();
    const rank = priority(name);
    const prior = libraries.priorities.get(key);
    if (prior === undefined || rank < prior) {
      references.set(key, reference);
      libraries.priorities.set(key, rank);
    }
  }
  for (let index = 0; index < tasks.length; index++) {
    const task = loadPointer(tasks.get(index) ?? GoPanic.nilPointer());
    if (task.isForAutomaticTypeDirective) continue;
    if (task.libFile !== undefined) {
      const record = loadPointer(task.libFile);
      task.normalizedFilePath = record.path;
      task.path = record.pathKey;
    }
    const bound = references.get(task.path.$value.text());
    if (bound !== undefined) task.libFile = bound;
  }
}

/** @go github.com/microsoft/TypeScript/tsc/internal/compiler#(*filesParser).parse */
export function parse(
  receiver: Pointer<filesParser> | undefined, context: Context | undefined, owner: Loader, tasks: Tasks,
): void {
  const libraries = selection(loadPointer(owner ?? GoPanic.nilPointer()));
  if (libraries) bindLibraries(owner, tasks, libraries);
  filesParser.compiler$start(receiver, context, owner, tasks, 0);
  goInterfaceNonNil(loadPointer(receiver ?? GoPanic.nilPointer()).wg).RunAndWait();
}

/** @go github.com/microsoft/TypeScript/tsc/internal/compiler#(*fileLoader).getDefaultLibFilePriority */
export function libraryPriority(owner: Loader, source: Pointer<SourceFile> | undefined): int {
  const loader = loadPointer(owner ?? GoPanic.nilPointer());
  const libraries = selection(loader);
  if (libraries) return libraries.priorities.get(SourceFile.PathKey(source).$value.text()) ?? $state.Libs.length + 2;
  const original = SourceFile.FileName(source);
  const [relative, inside] = original.RelativeTo(loader.defaultLibraryPath);
  return inside && relative.$value.sourceLength() !== 0
    ? priority(original.BaseName().text())
    : $state.Libs.length + 2;
}
