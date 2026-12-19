import { GoString } from "@gotots/runtime/string-value.js";
import type { int } from "@gotots/runtime/scalars.js";
import { propertyLocation } from "@tsonic/typescript-runtime";
import { ModeDir } from "@gotots/gostdlib/io/fs.js";
import { IoFsFileModeValueOperations as Mode } from "@gotots/gostdlib/internal/facets/named-io-fs.js";
import { $goInterfaceAdapter$PointerTo_Named_bundled$fileInfo as FileInfo } from "../support/interface-adapters/packages/bundled.js";
import { fileInfo } from "../modules/github.com/microsoft/!type!script/tsc/internal/bundled/embed.js";
import { GetDefaultLibFileName, GetLibFileName } from "../modules/github.com/microsoft/!type!script/tsc/internal/tsoptions/enummaps.js";
import { NewCompilerDiagnostic, NewDiagnostic } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/diagnostic.js";
import { collect } from "./references.js";
import type { FileRef } from "./syntax.js";
import { TSFalse, TSTrue } from "../modules/github.com/microsoft/!type!script/tsc/internal/core/tristate.js";
import { $state as messages } from "../packages/github.com/microsoft/!type!script/tsc/internal/diagnostics/package.js";
import { $state as optionsState } from "../packages/github.com/microsoft/!type!script/tsc/internal/tsoptions/state.js";
import { $goInterfaceAdapter$string as StringArgument } from "../support/interface-adapters/language/scalars.js";
import { fromHostString, toHostString } from "@gotots/gostdlib/internal/portable/utf8/codec.js";
import { RuntimeSlice } from "@gotots/runtime/slice.js";
import { WrapFS, LibPath } from "../modules/github.com/microsoft/!type!script/tsc/internal/bundled/bundled.js";
import { CaseInsensitive, CaseSensitive, CaseSensitivity_PathKey, type CaseSensitivity } from "../modules/github.com/microsoft/!type!script/tsc/internal/tspath/path.js";
import {
  RootedDirectoryPathFromAbsolute, RootedFilePath, ToRootedFilePath, type RootedPath,
} from "../modules/github.com/microsoft/!type!script/tsc/internal/tspath/rooted_path.js";
import { Entries } from "../modules/github.com/microsoft/!type!script/tsc/internal/vfs/vfs.js";
import { Wrap, Replacements } from "../modules/github.com/microsoft/!type!script/tsc/internal/vfs/wrapvfs/wrapvfs.js";
import { NewParsedCommandLine, ParsedCommandLine } from "../modules/github.com/microsoft/!type!script/tsc/internal/tsoptions/parsedcommandline.js";
import {
  ParseConfigFileTextToJson, convertCompilerOptionsFromJsonWorker,
  GetParsedCommandLineOfConfigFile, NewDefaultParseConfigHost,
} from "../modules/github.com/microsoft/!type!script/tsc/internal/tsoptions/tsconfigparsing.js";
import type { Project, TranspileOptions } from "./api.js";
import { ParseCommandLine } from "../modules/github.com/microsoft/!type!script/tsc/internal/tsoptions/commandlineparser.js";

export function compilerOptions(
  settings: NonNullable<TranspileOptions["compilerOptions"]>,
  cwd: ReturnType<typeof RootedDirectoryPathFromAbsolute>, sensitivity: CaseSensitivity,
) {
  const empty = new RootedFilePath(GoString.empty);
  const [options, invalid] = ParseConfigFileTextToJson(
    empty, CaseSensitivity_PathKey(sensitivity, empty.AsPath()), fromHostString(JSON.stringify(settings)),
  );
  if (invalid.length) return { invalid };
  const [parsed, errors] = convertCompilerOptionsFromJsonWorker(options, cwd, empty);
  return { selected: parsed?.value.CompilerOptions, errors };
}

function readOnly(): never {
  throw new Error("Checking a source project must not modify its file system");
}

export function workspace(input: Pick<Project,
  "currentDirectory" | "useCaseSensitiveFileNames" | "files" | "includeBundledLibraries" | "selectedLibraries">) {
  const cwd = RootedDirectoryPathFromAbsolute(fromHostString(input.currentDirectory));
  const sensitivity = input.useCaseSensitiveFileNames ? CaseSensitive : CaseInsensitive;
  const key = (path: RootedPath) => CaseSensitivity_PathKey(sensitivity, path).$value.text();
  const resolve = (name: string) => ToRootedFilePath(fromHostString(name), cwd);
  let libraries = LibPath();
  const files = new Map<string, GoString>();
  const directories = new Map<string, { files: GoString[]; directories: GoString[] }>();

  function install(name: string, text: string) {
    const path = resolve(name);
    const fileKey = key(path.AsPath());
    if (files.has(fileKey)) throw new Error("Duplicate source file: " + name);
    files.set(fileKey, fromHostString(text));
    let child = path.AsPath();
    let isFile = true;
    for (;;) {
      const parent = child.Directory().AsPath();
      const parentKey = key(parent);
      const entry = directories.get(parentKey);
      if (entry) {
        (isFile ? entry.files : entry.directories).push(child.BaseName());
        break;
      }
      const same = parentKey === key(child);
      directories.set(parentKey, {
        files: isFile ? [child.BaseName()] : [],
        directories: isFile || same ? [] : [child.BaseName()],
      });
      if (same) break;
      child = parent;
      isFile = false;
    }
  }

  for (const [name, text] of input.files) install(name, text);
  const selected = new Map<string, RootedFilePath>();
  for (const [name, source] of input.selectedLibraries ?? []) {
    const [canonical, known] = GetLibFileName(fromHostString(name));
    if (!known || toHostString(canonical) !== name) {
      const defaults = optionsState.targetToLibMap;
      if (name !== "lib.d.ts" && !defaults.keys().some(target => toHostString(defaults.lookup(target)) === name)) {
        throw new TypeError("Invalid library name: " + name);
      }
    }
    selected.set(name, resolve(source));
  }

  if (input.selectedLibraries) {
    do {
      libraries = libraries.ResolveDirectory(GoString.fromText("unbound"));
    } while (directories.has(key(libraries.AsPath())));
  }
  const lookup = (path: RootedPath) => files.get(key(path));
  const operations = Replacements.$zero();
  operations.CaseSensitivity = () => sensitivity;
  operations.FileExists = path => lookup(path.AsPath()) !== undefined;
  operations.ReadFile = path => {
    const contents = lookup(path.AsPath());
    return [contents ?? GoString.empty, contents !== undefined];
  };
  operations.DirectoryExists = path => directories.has(key(path.AsPath()));
  operations.GetAccessibleEntries = path => {
    const entry = directories.get(key(path.AsPath()));
    const result = Entries.$zero();
    if (entry) {
      result.Files = RuntimeSlice.literal([...entry.files]);
      result.Directories = RuntimeSlice.literal([...entry.directories]);
    }
    return result;
  };
  operations.Realpath = path => path;
  operations.Stat = path => {
    const text = lookup(path);
    if (!text && !directories.has(key(path))) return undefined;
    const info = fileInfo.$fromStorage({
      name: path.BaseName(),
      mode: Mode.$project(text ? Mode.$wrap(0) : ModeDir),
      size: text ? BigInt(text.sourceLength()) : 0n,
    });
    return new FileInfo(propertyLocation({ info }, "info"));
  };
  operations.Chtimes = operations.WriteFile = operations.AppendFile = operations.Remove = readOnly;
  const memory = Wrap(undefined, operations);
  const fs = input.includeBundledLibraries ? WrapFS(memory) : memory;

  function parse(input: Project) {
    if (input.commandLine !== undefined) {
      if (input.rootFiles !== undefined || input.compilerOptions !== undefined || input.configFileName !== undefined) {
        throw new TypeError("A project command line cannot be combined with roots or configuration");
      }
      const config = ParseCommandLine(RuntimeSlice.literal(input.commandLine.map(arg => fromHostString(arg))), fs, cwd);
      if (!config) throw new Error("The compiler did not parse the command line");
      return { config: config.Errors.length ? undefined : config, errors: config.Errors };
    }
    if (input.configFileName !== undefined) {
      const [config, errors] = GetParsedCommandLineOfConfigFile(
        resolve(input.configFileName), undefined, undefined, NewDefaultParseConfigHost(fs), undefined,
      );
      return { config, errors };
    }
    const parsed = compilerOptions(input.compilerOptions, cwd, sensitivity);
    if (parsed.invalid) return { config: undefined, errors: parsed.invalid };
    const { selected, errors } = parsed;
    const roots = RuntimeSlice.literal(input.rootFiles.map(name => resolve(name).AsString()));
    const config = NewParsedCommandLine(selected, roots, RuntimeSlice.nil(), cwd, sensitivity);
    if (!config) throw new Error("The compiler did not create a command line");
    config.Errors = errors;
    return { config, errors };
  }
  function bound(name: GoString) {
    const path = selected.get(toHostString(name));
    return path && fs?.FileExists(path);
  }
  function selectLibraries(config: ParsedCommandLine) {
    if (!input.selectedLibraries) return;
    Object.assign(config, { tstsLibraries: { files: selected, priorities: new Map<string, int>() } });
    const options = ParsedCommandLine.CompilerOptions(config);
    if (!options) throw new Error("Missing compiler options");
    options.value.LibReplacement = TSFalse;
    if (options.value.NoLib === TSTrue || ParsedCommandLine.FileNames(config).length === 0) return;
    const validate = (file: GoString) => {
      if (bound(file)) return;
      const issue = NewCompilerDiagnostic(messages.Cannot_find_lib_definition_for_0,
        RuntimeSlice.literal([new StringArgument(file)]));
      config.Errors = config.Errors.appendOne(undefined, issue);
    };
    const names = options.value.Lib;
    if (names.isNil()) validate(GetDefaultLibFileName(options));
    for (let index = 0; index < names.length; index++) {
      const [file, known] = GetLibFileName(names.get(index));
      if (known) validate(file);
    }
  }
  function missingReferences(config: ParsedCommandLine, sources: readonly FileRef[]) {
    const result = [];
    if (input.selectedLibraries && ParsedCommandLine.CompilerOptions(config)?.value.NoLib !== TSTrue) {
      for (const file of sources) {
        for (const ref of collect(file.value.LibReferenceDirectives)) {
          const [name, known] = GetLibFileName(ref.value.FileName);
          if (known && !bound(name)) {
            result.push(NewDiagnostic(file, ref.value.TextRange, messages.Cannot_find_lib_definition_for_0,
              RuntimeSlice.literal([new StringArgument(ref.value.FileName)])));
          }
        }
      }
    }
    return result;
  }
  return { fs, libraries, resolve, parse, install, sensitivity, cwd,
    pathKey: (path: RootedFilePath) => key(path.AsPath()), selectLibraries, missingReferences };
}
