import { Background } from "@gotots/gostdlib/context.js";
import { fromHostString, toHostString } from "@gotots/gostdlib/internal/portable/utf8/codec.js";
import { $goProviderInterfaceBridge$Named_context$Context as Context } from "../support/provider-interface-bridges.js";
import { Options, TranspileModule, TranspileDeclaration } from "../modules/github.com/microsoft/!type!script/tsc/internal/transpile/transpile.js";
import { RootedDirectoryPathFromAbsolute } from "../modules/github.com/microsoft/!type!script/tsc/internal/tspath/rooted_path.js";
import { CaseSensitive } from "../modules/github.com/microsoft/!type!script/tsc/internal/tspath/path.js";
import type { TranspileOptions, TranspileOutput } from "./api.js";
import { compilerOptions } from "./project.js";
import { collect } from "./references.js";
import { publishDiagnostic } from "./diagnostics.js";
import { syntaxReader } from "./syntax.js";

function transpiler(emit: typeof TranspileModule) {
  return (input: string, options: TranspileOptions = {}): TranspileOutput => {
    const report = publishDiagnostic(syntaxReader());
    const { compilerOptions: settings, fileName, reportDiagnostics } = options;
    const parsed = settings && compilerOptions(settings, RootedDirectoryPathFromAbsolute(fromHostString("/")), CaseSensitive);
    const invalid = parsed && (parsed.invalid ?? parsed.errors);
    if (invalid?.length) return { outputText: "", diagnostics: collect(invalid).map(report) };
    const request = new Options(parsed?.selected, fromHostString(fileName ?? ""), reportDiagnostics === true);
    const result = emit(Context.$from(Background()), fromHostString(input), request);
    if (!result) throw new Error("The compiler did not return a transpilation result");
    return {
      outputText: toHostString(result.OutputText), diagnostics: collect(result.Diagnostics).map(report),
      ...(result.SourceMapText.sourceLength() ? { sourceMapText: toHostString(result.SourceMapText) } : {}),
    };
  };
}

export const transpileModule = transpiler(TranspileModule);
export const transpileDeclaration = transpiler(TranspileDeclaration);
