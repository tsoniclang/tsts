import "../program.js";
import { publishDiagnostic } from "./diagnostics.js";
export { formatDiagnostics } from "./diagnostics.js";
export { getBundledLibraryClosure } from "./libraries.js";
export { transpileModule, transpileDeclaration } from "./transpile.js";
import { openProgram } from "./program.js";
export { checkTsonicProject } from "./tsonic.js";
import { checkerQueries } from "./checker.js";
import { workspace } from "./project.js";
import { collect } from "./references.js";
import { syntaxReader } from "./syntax.js";
import { registerCheckedTree } from "./target.js";

export { createTargetAst } from "./target.js";
export * from "./syntax-kinds.js";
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
import type { checkProject as Check, SourceFileQueries, SourceProgramQueries, Node as PublicNode } from "./api.js";
import { prepareExtensions } from "./extensions.js";
export { TstsSourceProviderContractVersion } from "./provider-api.js";
export { providerTypeFamilyFactKey, providerVirtualDeclarationFactKey } from "./provider-facts.js";
export { defineExtensionFactKey } from "./facts.js";
export {
  canonicalIdentityFactKey, createSourceSemanticsExtension, sourcePrimitive, sourcePrimitiveFactKey, sourceMarkerFactKey,
} from "./semantics.js";

export const checkProject: typeof Check = input => {
  if ("extensionHostOptions" in input) throw new TypeError("Register extensions directly on the checked project");
  const project = workspace(input);
  const { config, errors } = project.parse(input);
  const tree = syntaxReader();
  const { ast, files, nodes } = tree;
  const diagnostic = publishDiagnostic(tree);

  if (!config) return { kind: "invalid-config", diagnostics: collect(errors).map(diagnostic), extensionDiagnostics: [] };
  const scope = prepareExtensions(input.extensions ?? [], project, nodes, input.requiredProviderModules ?? []);
  const { common, sourceFiles, checker, diagnostics, checkingEnabled, checkedTypes } =
    openProgram(project, config, tree, scope.providers.resolver(), scope.providers.document, undefined);
  const queries = new WeakMap<PublicNode, SourceFileQueries>();
  const { queries: sourceChecker, typeShape, owns } = checkerQueries(checker, nodes, checkedTypes);
  const source: Omit<SourceProgramQueries, "getSourceFiles"> = {
    ...common,
    getSourceFileQueries(sourceFile) {
      if (!files.owns(sourceFile)) throw new TypeError("Expected an exact source file from this program");
      const prior = queries.get(sourceFile);
      if (prior) return prior;
      const result = Object.freeze({ sourceFile, ast, checker: sourceChecker, typeShape });
      queries.set(sourceFile, result);
      return result;
    },
  };
  const extensions = scope.complete(Object.freeze({ ...source, getSourceFiles: () => sourceFiles }), owns, checkedTypes);
  const checked = {
    ...source, sourceFiles, diagnostics, checkingEnabled, extensionDiagnostics: extensions.extensionDiagnostics,
    get sourceFacts() {
      if (!extensions.sourceFacts) throw new Error("Source facts were not published");
      return extensions.sourceFacts;
    },
  };
  if (checkedTypes
      && !extensions.extensionDiagnostics.some(issue => issue.category === "error")) {
    registerCheckedTree(tree);
  }
  return { kind: "program", program: checked };
};
