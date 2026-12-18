import { GoString } from "@gotots/runtime/string-value.js";
import { propertyLocation } from "@tsonic/typescript-runtime";
import { ModeDir } from "@gotots/gostdlib/io/fs.js";
import { IoFsFileModeValueOperations as Mode } from "@gotots/gostdlib/internal/facets/named-io-fs.js";
import { $goInterfaceAdapter$PointerTo_Named_bundled$fileInfo as FileInfo } from "../support/interface-adapters/packages/bundled.js";
import { fileInfo } from "../modules/github.com/microsoft/!type!script/tsc/internal/bundled/embed.js";
import { GetDefaultLibFileName, GetLibFileName } from "../modules/github.com/microsoft/!type!script/tsc/internal/tsoptions/enummaps.js";
import { NewCompilerDiagnostic } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/diagnostic.js";
import { TSFalse, TSTrue } from "../modules/github.com/microsoft/!type!script/tsc/internal/core/tristate.js";
import { $state as messages } from "../packages/github.com/microsoft/!type!script/tsc/internal/diagnostics/package.js";
import { $goInterfaceAdapter$string as StringArgument } from "../support/interface-adapters/language/scalars.js";
import { fromHostString, toHostString } from "@gotots/gostdlib/internal/portable/utf8/codec.js";
import { RuntimeSlice } from "@gotots/runtime/slice.js";
import { WrapFS, LibPath } from "../modules/github.com/microsoft/!type!script/tsc/internal/bundled/bundled.js";
import { CaseInsensitive, CaseSensitive, CaseSensitivity_PathKey } from "../modules/github.com/microsoft/!type!script/tsc/internal/tspath/path.js";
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
import type { Project } from "./api.js";

function readOnly(): never {
  throw new Error("Checking a source project must not modify its file system");
}

export function workspace(input: Project) {
  const cwd = RootedDirectoryPathFromAbsolute(fromHostString(input.currentDirectory));
  const sensitivity = input.useCaseSensitiveFileNames ? CaseSensitive : CaseInsensitive;
  const key = (path: RootedPath) => CaseSensitivity_PathKey(sensitivity, path).$value.text();
  const resolve = (name: string) => ToRootedFilePath(fromHostString(name), cwd);
  const libraries = LibPath();
  const files = new Map<string, GoString>();
  const directories = new Map<string, { files: GoString[]; directories: GoString[] }>();

  for (const [name, text] of input.files) {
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

  const selected = new Map<string, string>();
  for (const [name, source] of input.selectedLibraries ?? []) {
    const [canonical, known] = GetLibFileName(fromHostString(name));
    if (!known || toHostString(canonical) !== name) throw new TypeError("Invalid library name: " + name);
    const requested = libraries.ResolveFile(canonical);
    selected.set(key(requested.AsPath()), key(resolve(source).AsPath()));
  }

  const lookup = (path: RootedPath) => {
    const pathKey = key(path);
    return files.get(selected.get(pathKey) ?? pathKey);
  };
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
  const fs = input.includeBundledLibraries && input.selectedLibraries === undefined ? WrapFS(memory) : memory;

  function parse() {
    if (input.configFileName !== undefined) {
      const [config, errors] = GetParsedCommandLineOfConfigFile(
        resolve(input.configFileName), undefined, undefined, NewDefaultParseConfigHost(fs), undefined,
      );
      return { config, errors };
    }
    const empty = new RootedFilePath(GoString.empty);
    const [options, invalid] = ParseConfigFileTextToJson(
      empty, CaseSensitivity_PathKey(sensitivity, empty.AsPath()), fromHostString(JSON.stringify(input.compilerOptions)),
    );
    if (invalid.length) return { config: undefined, errors: invalid };
    const [parsed, errors] = convertCompilerOptionsFromJsonWorker(options, cwd, empty);
    const roots = RuntimeSlice.literal(input.rootFiles.map(name => resolve(name).AsString()));
    const config = NewParsedCommandLine(parsed?.value.CompilerOptions, roots, RuntimeSlice.nil(), cwd, sensitivity);
    if (!config) throw new Error("The compiler did not create a command line");
    config.Errors = errors;
    return { config, errors };
  }
  function selectLibraries(config: ParsedCommandLine) {
    if (!input.selectedLibraries) return;
    const options = ParsedCommandLine.CompilerOptions(config);
    if (!options) throw new Error("Missing compiler options");
    options.value.LibReplacement = TSFalse;
    if (options.value.NoLib === TSTrue || ParsedCommandLine.FileNames(config).length === 0) return;
    const validate = (file: GoString) => {
      if (selected.has(key(libraries.ResolveFile(file).AsPath()))) return;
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
  return { fs, libraries, resolve, parse, selectLibraries };
}
