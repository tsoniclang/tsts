import "../program.js";
import { Background } from "@gotots/gostdlib/context.js";
import { toHostString } from "@gotots/gostdlib/internal/portable/utf8/codec.js";
import { RuntimeSlice } from "@gotots/runtime/slice.js";
import { $goProviderInterfaceBridge$Named_context$Context as Context } from "../support/provider-interface-bridges.js";
import { $goInterfaceAdapter$PointerTo_Named_compiler$Program as ProgramHost } from "../support/interface-adapters/packages/compiler.js";
import { $goInterfaceAdapter$PointerTo_Named_ast$SourceFile as FileName } from "../support/interface-adapters/packages/ast.js";
import { Node, SourceFile } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";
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
import { collect } from "./references.js";
import { fileNode, syntaxReader } from "./syntax.js";
import { registerCheckedTree } from "./target.js";

export { createTargetAst } from "./target.js";
export {
  argumentPassingFactKey,
  sourceSemanticsExtensionId,
  functionPointerFactKey,
  pointerFactKey,
  rawPointerFactKey,
  pointerOperationFactKey,
  rawPointerOperationFactKey,
  structFactKey,
  fieldFactKey,
  attributeFactKey,
  defaultValueFactKey,
  flowStateFactKey,
} from "./operation-keys.js";
export { defaultTargetAstEncodingLimits, TargetAstEncodingError } from "./print-budget.js";
import type { checkProject as Check, Diagnostic as Issue, SourceFileQueries, SourceProgramQueries, Node as PublicNode } from "./api.js";
import { prepareExtensions } from "./extensions.js";
export { TstsSourceProviderContractVersion } from "./provider-api.js";
export { providerTypeFamilyFactKey, providerVirtualDeclarationFactKey } from "./provider-facts.js";
export { defineExtensionFactKey } from "./facts.js";
export {
  createSourceSemanticsExtension, sourcePrimitive, sourcePrimitiveFactKey, sourceMarkerFactKey,
} from "./semantics.js";
import { sameLocation, type Location } from "@tsonic/typescript-runtime";

export const checkProject: typeof Check = input => {
  if ("extensionHostOptions" in input) throw new TypeError("Register extensions directly on the checked project");
  const project = workspace(input);
  const { config, errors } = project.parse();
  const tree = syntaxReader();
  const { ast, files, nodes, root, position } = tree;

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
      fileName: file && toHostString(SourceFile.FileName(file).AsString()),
      loc: file ? { pos: position(file, pos), end: position(file, end) } : { pos, end },
    };
  }

  if (!config) return { kind: "invalid-config", diagnostics: collect(errors).map(diagnostic), extensionDiagnostics: [] };
  project.selectLibraries(config);
  const host = NewCompilerHost(project.fs, project.libraries, undefined, undefined, undefined);
  const options = ProgramConfig.$zero();
  options.SingleThreaded = TSTrue;
  options.Config = config;
  const scope = input.extensions?.length ? prepareExtensions(input.extensions, project, nodes) : undefined;
  const factories = ProgramFactories.$zero();
  factories.CreateModuleResolver = scope?.providers.resolver();
  const context = Context.$from(Background());
  const [program, failure] = NewProgram(context,
    new ProgramOptions(options, new ProgramHosts(host, undefined), factories));
  if (failure || !program) throw new Error("The compiler did not construct the requested program");

  let all = GetDiagnosticsOfAnyProgram(context, new ProgramHost(program), RuntimeSlice.nil(), true,
    (ctx, file) => Program.GetBindDiagnostics(program, ctx, file),
    (ctx, file) => Program.GetSemanticDiagnostics(program, ctx, file));
  const sources = collect(Program.GetSourceFiles(program));
  for (const issue of project.missingReferences(config, sources)) all = all.appendOne(undefined, issue);
  const diagnostics = collect(SortAndDeduplicateDiagnostics(all)).map(diagnostic);
  const sourceFiles = Object.freeze(sources.map(root));
  const queries = new WeakMap<PublicNode, SourceFileQueries>();
  const [checker] = Program.GetTypeChecker(program, context);
  if (!checker) throw new Error("Missing checker for the selected program");
  const effective = Program.Options(program)?.value;
  const checkingEnabled = effective?.NoCheck !== TSTrue && effective?.ListFilesOnly !== TSTrue;
  const checkedTypes = checkingEnabled && !diagnostics.some(issue => issue.category === 1);
  const { queries: sourceChecker, typeShape, owns } = checkerQueries(checker, nodes, checkedTypes);

  function moduleSpecifier(input: PublicNode) {
    const specifier = nodes.require(input);
    if (!IsStringLiteralLike(specifier)) return undefined;
    const parent = specifier.value.Parent;
    const file = GetSourceFileOfNode(specifier);
    if (!parent || !file || !files.owns(file.value)) return undefined;
    const owner = parent.value.Parent;
    const isStatic = (IsImportDeclaration(parent) || IsExportDeclaration(parent))
      ? sameLocation(Node.ModuleSpecifier(parent), specifier)
      : IsLiteralTypeNode(parent) && sameLocation(Node.AsLiteralTypeNode(parent)?.value.Literal, specifier)
        && owner && IsImportTypeNode(owner) && sameLocation(Node.AsImportTypeNode(owner)?.Argument, parent);
    return isStatic ? { specifier, file } : undefined;
  }
  function resolution(input: PublicNode) {
    const access = moduleSpecifier(input);
    if (!access) return undefined;
    const { specifier, file } = access;
    const resolved = Program.GetResolvedModuleFromModuleSpecifier(program, new FileName(file), specifier);
    return resolved && ResolvedModule.IsResolved(resolved) ? resolved : undefined;
  }

  const source: Omit<SourceProgramQueries, "getSourceFiles"> = {
    ast,
    getSourceFile(name) {
      const file = Program.GetSourceFile(program, project.resolve(name));
      return file && root(file);
    },
    containsSourceFile: files.owns,
    getProviderDocument(file) {
      const sourceFile = Node.AsSourceFile(files.require(file));
      return sourceFile && scope?.providers.document(SourceFile.FileName(sourceFile));
    },
    getSourceFileQueries(sourceFile) {
      if (!files.owns(sourceFile)) throw new TypeError("Expected an exact source file from this program");
      const prior = queries.get(sourceFile);
      if (prior) return prior;
      const result = Object.freeze({ sourceFile, ast, checker: sourceChecker, typeShape });
      queries.set(sourceFile, result);
      return result;
    },
    getModuleSpecifierText(node) {
      const access = moduleSpecifier(node);
      return access && toHostString(Node.Text(access.specifier));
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
  };
  const extensions = scope?.complete(Object.freeze({ ...source, getSourceFiles: () => sourceFiles }), owns, checkedTypes)
    ?? { extensionDiagnostics: [] };
  const checked = { ...source, sourceFiles, diagnostics, checkingEnabled, ...extensions };
  if (checkedTypes
      && !extensions.extensionDiagnostics.some(issue => issue.category === "error")) {
    registerCheckedTree(checked, tree);
  }
  return { kind: "program", program: checked };
};
