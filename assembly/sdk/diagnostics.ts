import { propertyLocation, type Location } from "@tsonic/typescript-runtime";
import { RuntimeSlice } from "@gotots/runtime/slice.js";
import { Builder } from "@gotots/gostdlib/strings.js";
import { fromHostString, toHostString } from "@gotots/gostdlib/internal/portable/utf8/codec.js";
import { $goInterfaceAdapter$PointerTo_Named_strings$Builder as Writer } from "../support/interface-adapters/packages/strings.js";
import { $state as locale } from "../packages/github.com/microsoft/!type!script/tsc/internal/locale/state.js";
import { Locale } from "../modules/github.com/microsoft/!type!script/tsc/internal/locale/locale.js";
import { FormattingOptions, FromASTDiagnostics, WriteFormatDiagnostic } from "../modules/github.com/microsoft/!type!script/tsc/internal/diagnosticwriter/diagnosticwriter.js";
import { RootedDirectoryPathFromAbsolute } from "../modules/github.com/microsoft/!type!script/tsc/internal/tspath/rooted_path.js";
import { CaseSensitive } from "../modules/github.com/microsoft/!type!script/tsc/internal/tspath/path.js";
import { Diagnostic } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/diagnostic.js";
import { SourceFile } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";
import type { Diagnostic as Issue } from "./api.js";
import { collect } from "./references.js";
import { fileNode, type syntaxReader } from "./syntax.js";

const diagnostics = new WeakMap<Issue, Location<Diagnostic>>();

export function publishDiagnostic({ position, nodes }: ReturnType<typeof syntaxReader>) {
  return function publish(issue: Location<Diagnostic>): Issue {
    const file = Diagnostic.File(issue);
    const pos = Diagnostic.Pos(issue);
    const end = Diagnostic.End(issue);
    const result = Object.freeze({
      category: Diagnostic.Category(issue), code: Diagnostic.Code(issue),
      message: toHostString(Diagnostic.String(issue)),
      chain: Object.freeze(collect(Diagnostic.MessageChain(issue)).map(publish)),
      related: Object.freeze(collect(Diagnostic.RelatedInformation(issue)).map(publish)),
      file: file && nodes.publish(fileNode(file)),
      fileName: file && toHostString(SourceFile.FileName(file).AsString()),
      loc: Object.freeze(file ? { pos: position(file, pos), end: position(file, end) } : { pos, end }),
    });
    diagnostics.set(result, issue);
    return result;
  };
}

export const formatDiagnostics = (issues: readonly Issue[], currentDirectory = "/"): string => {
  if (!issues.length) return "";
  const input = RuntimeSlice.literal<Location<Diagnostic> | undefined>(issues.map(issue => {
    const selected = diagnostics.get(issue);
    if (!selected) throw new TypeError("Expected an exact compiler diagnostic");
    return selected;
  }));
  const options = new FormattingOptions(Locale.$fromStorage(locale.Default), CaseSensitive,
    RootedDirectoryPathFromAbsolute(fromHostString(currentDirectory)), fromHostString("\n"));
  const output = propertyLocation({ buffer: new Builder() }, "buffer");
  const writer = new Writer(output);
  for (const issue of collect(FromASTDiagnostics(input))) WriteFormatDiagnostic(writer, issue, options);
  return toHostString(Builder.String(output.value));
};
