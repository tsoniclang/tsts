import { fromHostString, toHostString } from "@gotots/gostdlib/internal/portable/utf8/codec.js";
import { $state as bundle } from "../packages/github.com/microsoft/!type!script/tsc/internal/bundled/state.js";
import { LibPath, WrapFS } from "../modules/github.com/microsoft/!type!script/tsc/internal/bundled/bundled.js";
import { SourceFileParseOptions } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/parseoptions.js";
import { ScriptKindTS } from "../modules/github.com/microsoft/!type!script/tsc/internal/core/scriptkind.js";
import { ParseSourceFile } from "../modules/github.com/microsoft/!type!script/tsc/internal/parser/parser.js";
import { CaseSensitivity_PathKey, CaseSensitive } from "../modules/github.com/microsoft/!type!script/tsc/internal/tspath/path.js";
import { GetLibFileName } from "../modules/github.com/microsoft/!type!script/tsc/internal/tsoptions/enummaps.js";
import type { BundledLibrarySource } from "./api.js";
import { collect } from "./references.js";

interface Library {
  readonly source: BundledLibrarySource;
  readonly references: readonly string[];
}

const libraries = new Map<string, Library>();

function library(name: string) {
  const prior = libraries.get(name);
  if (prior) return prior;
  if (!collect(bundle.LibNames).some(item => toHostString(item) === name)) {
    throw new Error("Unknown bundled library: " + name);
  }
  const options = SourceFileParseOptions.$zero();
  const path = LibPath().ResolveFile(fromHostString(name));
  options.FileName = path;
  options.PathKey = CaseSensitivity_PathKey(CaseSensitive, path.AsPath());
  const fs = WrapFS(undefined);
  if (!fs) throw new Error("Bundled compiler file system missing");
  const [bytes, found] = fs.ReadFile(path);
  if (!found) throw new Error("Missing bundled library: " + name);
  const file = ParseSourceFile(options, bytes, ScriptKindTS);
  if (!file) throw new Error("Invalid bundled library: " + name);
  const references = collect(file.value.LibReferenceDirectives).map(ref => {
    const [name, known] = GetLibFileName(ref.value.FileName);
    if (!known) throw new Error("Unknown library reference: " + toHostString(ref.value.FileName));
    return toHostString(name);
  });
  const source = Object.freeze({ name, path: toHostString(path.AsString()), text: toHostString(bytes) });
  const entry = { source, references };
  libraries.set(name, entry);
  return entry;
}

export const getBundledLibraryClosure = (names: readonly string[]): readonly BundledLibrarySource[] => {
  const result = new Map<string, BundledLibrarySource>();
  const pending = new Set<string>();
  function visit(name: string) {
    if (result.has(name)) return;
    if (pending.has(name)) throw new Error("Bundled library cycle at " + name);
    pending.add(name);
    const { source, references } = library(name);
    for (const ref of references) visit(ref);
    result.set(name, source);
    pending.delete(name);
  }
  for (const name of [...names].sort()) visit(name);
  return Object.freeze([...result.values()]);
};
