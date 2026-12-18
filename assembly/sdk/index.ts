import "../program.js";
import { Background } from "@gotots/gostdlib/context.js";
import { toHostString } from "@gotots/gostdlib/internal/portable/utf8/codec.js";
import { RuntimeSlice } from "@gotots/runtime/slice.js";
import { $goProviderInterfaceBridge$Named_context$Context as Context } from "../support/provider-interface-bridges.js";
import { $goInterfaceAdapter$PointerTo_Named_compiler$Program as ProgramHost } from "../support/interface-adapters/packages/compiler.js";
import { $goInterfaceAdapter$PointerTo_Named_ast$SourceFile as FileName } from "../support/interface-adapters/packages/ast.js";
import { Node } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";
import { IsExportDeclaration, IsImportDeclaration, IsImportTypeNode, IsLiteralTypeNode } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast_generated.js";
import { GetSourceFileOfNode, IsStringLiteralLike } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/utilities.js";
import { Diagnostic } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/diagnostic.js";
import { TSTrue } from "../modules/github.com/microsoft/!type!script/tsc/internal/core/tristate.js";
import { NewCompilerHost } from "../modules/github.com/microsoft/!type!script/tsc/internal/compiler/host.js";
import {
  GetDiagnosticsOfAnyProgram, NewProgram, Program, ProgramConfig, ProgramFactories, ProgramHosts,
  ProgramOptions, SortAndDeduplicateDiagnostics,
} from "../modules/github.com/microsoft/!type!script/tsc/internal/compiler/program.js";
import { ResolvedModule } from "../modules/github.com/microsoft/!type!script/tsc/internal/module/types.js";
import { checkerQueries } from "./checker.js";
import { workspace } from "./project.js";
import { collect, fileNode, syntaxReader } from "./syntax.js";
import type { checkProject as Check, Diagnostic as Issue, SourceFileQueries, Node as PublicNode } from "./api.js";
import { sameLocation, type Location } from "@tsonic/typescript-runtime";

export const checkProject: typeof Check = input => {
  const project = workspace(input);
  const { config, errors } = project.parse();
  const { ast, files, nodes, root, position } = syntaxReader();

  function diagnostic(issue: Location<Diagnostic>): Issue {
    const file = Diagnostic.File(issue);
    const pos = Diagnostic.Pos(issue);
    const end = Diagnostic.End(issue);
    return {
      category: Diagnostic.Category(issue),
      code: Diagnostic.Code(issue),
      message: toHostString(Diagnostic.String(issue)),
      chain: collect(Diagnostic.MessageChain(issue)).map(diagnostic),
      related: collect(Diagnostic.RelatedInformation(issue)).map(diagnostic),
      file: file && nodes.publish(fileNode(file)),
      loc: file ? { pos: position(file, pos), end: position(file, end) } : { pos, end },
    };
  }

  if (!config) return { kind: "invalid-config", diagnostics: collect(errors).map(diagnostic), extensionDiagnostics: [] };
  project.selectLibraries(config);
  const host = NewCompilerHost(project.fs, project.libraries, undefined, undefined, undefined);
  const options = ProgramConfig.$zero();
  options.SingleThreaded = TSTrue;
  options.Config = config;
  const context = Context.$from(Background());
  const [program, failure] = NewProgram(context,
    new ProgramOptions(options, new ProgramHosts(host, undefined), ProgramFactories.$zero()));
  if (failure || !program) throw new Error("The compiler did not construct the requested program");

  const all = GetDiagnosticsOfAnyProgram(context, new ProgramHost(program), RuntimeSlice.nil(), true,
    (ctx, file) => Program.GetBindDiagnostics(program, ctx, file),
    (ctx, file) => Program.GetSemanticDiagnostics(program, ctx, file));
  const diagnostics = collect(SortAndDeduplicateDiagnostics(all)).map(diagnostic);
  const sourceFiles = collect(Program.GetSourceFiles(program)).map(root);
  const queries = new WeakMap<PublicNode, SourceFileQueries>();
  const [checker] = Program.GetTypeChecker(program, context);
  if (!checker) throw new Error("Missing checker for the selected program");
  const sourceChecker = checkerQueries(checker, nodes);

  function resolution(input: PublicNode) {
    const specifier = nodes.require(input);
    if (!IsStringLiteralLike(specifier)) return undefined;
    const parent = specifier.value.Parent;
    const file = GetSourceFileOfNode(specifier);
    if (!parent || !file || !files.owns(fileNode(file).value)) return undefined;
    const owner = parent.value.Parent;
    const isStatic = (IsImportDeclaration(parent) || IsExportDeclaration(parent))
      ? sameLocation(Node.ModuleSpecifier(parent), specifier)
      : IsLiteralTypeNode(parent) && sameLocation(Node.AsLiteralTypeNode(parent)?.value.Literal, specifier)
        && owner && IsImportTypeNode(owner) && sameLocation(Node.AsImportTypeNode(owner)?.Argument, parent);
    if (!isStatic) return undefined;
    const resolved = Program.GetResolvedModuleFromModuleSpecifier(program, new FileName(file), specifier);
    return resolved && ResolvedModule.IsResolved(resolved) ? resolved : undefined;
  }

  return {
    kind: "program",
    program: {
      diagnostics, extensionDiagnostics: [], ast, sourceFiles,
      checkingEnabled: Program.Options(program)?.value.NoCheck !== TSTrue,
      getSourceFile(name) {
        const file = Program.GetSourceFile(program, project.resolve(name));
        return file && root(file);
      },
      containsSourceFile: files.owns,
      getSourceFileQueries(sourceFile) {
        files.require(sourceFile);
        const prior = queries.get(sourceFile);
        if (prior) return prior;
        const result = { sourceFile, ast, checker: sourceChecker };
        queries.set(sourceFile, result);
        return result;
      },
      getCheckedModulePackage(specifier) {
        const id = resolution(specifier)?.value.PackageId;
        if (!id || !id.Name.sourceLength()) return undefined;
        return { name: toHostString(id.Name), version: toHostString(id.Version), subpath: toHostString(id.SubModuleName) };
      },
      resolveModuleSourceFile(specifier) {
        const resolved = resolution(specifier);
        const file = resolved && Program.GetSourceFileForResolvedModule(program, resolved);
        return file && root(file);
      },
    },
  };
};
