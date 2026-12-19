import type {
  CompilerExtension, Node as PublicNode, SourceFile, SourceAnalysisFactAccess, SourceProgramQueries,
  Symbol, ProviderDocument, ProviderTypeFamilyFact, ProviderVirtualDeclarationFact, ProviderExportMaterializationContext,
} from "./api.js";
import type { ProviderVirtualCompilerMetadata } from "./model-markers.js";
import type { SourcePrimitiveKind } from "./declarations.js";
import { renderProviderFunctionSignatureMarker, renderProviderSourcePrimitiveMarker } from "./model-markers.js";
import { collectProviderTypeFamilyRenderGroups, getProviderSourceExportName } from "./model-names.js";
import { defineExtensionFactKey } from "./facts.js";
import { bindProviderMembers, bindParameters, memberIdentity, type ParameterWriter } from "./provider-members.js";
import { visit } from "./semantics.js";
import type { syntaxReader } from "./syntax.js";
import { Node } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";
import { IsFunctionTypeNode } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast_generated.js";
import { KindBigIntKeyword, KindBooleanKeyword, KindNumberKeyword, KindStringKeyword } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/kind_generated.js";

export const providerOwner: CompilerExtension = { identity: { id: "tsts.provider", version: "1" } };
export const providerVirtualDeclarationFactKey = defineExtensionFactKey<ProviderVirtualDeclarationFact>({
  extensionId: providerOwner.identity.id,
  name: "virtualDeclaration",
  snapshot: fact => Object.freeze({ ...fact }),
  equals: (left, right) => left.providerId === right.providerId && left.providerVersion === right.providerVersion
    && left.providerModuleId === right.providerModuleId && left.artifactFileName === right.artifactFileName
    && left.moduleSpecifier === right.moduleSpecifier && left.exportName === right.exportName
    && left.exportId === right.exportId && left.memberId === right.memberId && left.memberStatic === right.memberStatic
    && left.signatureId === right.signatureId,
});

export const providerTypeFamilyFactKey = defineExtensionFactKey<ProviderTypeFamilyFact>({
  extensionId: providerOwner.identity.id,
  name: "typeFamily",
  snapshot: family => Object.freeze({
    exportName: family.exportName,
    variants: Object.freeze(family.variants.map(item => Object.freeze({
      sourceTypeArgumentCount: item.sourceTypeArgumentCount,
      declaration: providerVirtualDeclarationFactKey.snapshot(item.declaration),
    }))),
  }),
  equals: (left, right) => left.exportName === right.exportName && left.variants.length === right.variants.length
    && left.variants.every((item, index) => {
      const other = right.variants[index];
      return !!other && item.sourceTypeArgumentCount === other.sourceTypeArgumentCount
        && providerVirtualDeclarationFactKey.equals(item.declaration, other.declaration);
    }),
});

type LinkedExport = Omit<ProviderExportMaterializationContext, "facts">;
type NodeDirectory = ReturnType<typeof syntaxReader>["nodes"];

function linkDocument(
  source: SourceProgramQueries, nodes: NodeDirectory, file: SourceFile, document: ProviderDocument,
  metadata: ProviderVirtualCompilerMetadata, write: SourceAnalysisFactAccess["set"], setParameter: ParameterWriter, notify: (item: LinkedExport) => void,
) {
  const queries = source.getSourceFileQueries(file);
  const { ast, checker } = queries;
  const { provider, declarationModel, sourceText } = document;
  if (sourceText !== ast.getSourceText(file)) throw new Error("Provider source is not the selected file");
  const exports = new Map(declarationModel.exports.map(entry => [entry.id, entry]));
  const byName = new Map(metadata.directDeclarations.map(entry => [entry.localName, entry.id]));
  const identities = new Map<string, ProviderVirtualDeclarationFact>();
  const symbols = new Map<string, Symbol>();
  const primitives = new Map<string, { node: PublicNode; primitive: SourcePrimitiveKind }[]>();
  for (const row of declarationModel.exports) {
    identities.set(row.id, Object.freeze({
      providerId: provider.id, providerVersion: provider.version, providerModuleId: declarationModel.providerModuleId,
      moduleSpecifier: declarationModel.moduleSpecifier, artifactFileName: ast.getFileName(file),
      exportName: getProviderSourceExportName(row), exportId: row.id,
    }));
  }
  const functions = new Map(metadata.renderedFunctionSignatures.map(marker => [renderProviderFunctionSignatureMarker(marker.marker), marker]));
  const types = new Map(metadata.renderedSourcePrimitives.map(marker => [renderProviderSourcePrimitiveMarker(marker.marker), marker]));
  let longest = 0;
  for (const marker of functions.keys()) longest = Math.max(longest, marker.length);
  for (const marker of types.keys()) longest = Math.max(longest, marker.length);
  visit(source, file, node => {
    const ref = nodes.require(node);
    const parent = ast.parent(node);
    const kind = ref.value.Kind;
    const isFunction = IsFunctionTypeNode(ref);
    if (isFunction || kind === KindBooleanKeyword || kind === KindNumberKeyword || kind === KindBigIntKeyword || kind === KindStringKeyword) {
      if (isFunction ? !functions.size : !types.size) return;
      const range = ast.authoredRange(node);
      if (range.kind !== "authored") throw new Error("Missing authored provider type");
      const prefix = sourceText.slice(Math.max(0, range.start - longest), range.start);
      const start = prefix.lastIndexOf("/*");
      if (start < 0) return;
      const marker = prefix.slice(start);
      if (isFunction) {
        const signature = functions.get(marker);
        if (!signature) return;
        const owner = identities.get(signature.exportId);
        if (!owner) throw new Error("Missing function type owner");
        const member = exports.get(signature.exportId)?.members?.find(item => item.id === signature.memberId);
        if (signature.memberId !== undefined && !member) throw new Error("Missing provider callable member");
        write(node, providerVirtualDeclarationFactKey, {
          ...member ? memberIdentity(owner, member) : owner, signatureId: signature.signatureId,
        });
        bindParameters(queries, node, signature.parameters, setParameter);
        functions.delete(marker);
      } else {
        const primitive = types.get(marker);
        if (!primitive) return;
        const rows = primitives.get(primitive.exportId) ?? [];
        rows.push(Object.freeze({ node, primitive: primitive.primitive }));
        primitives.set(primitive.exportId, rows);
        types.delete(marker);
      }
      return;
    }
    if (!parent || !ast.is.IsIdentifier(node)) return;
    const top = ast.is.IsVariableDeclaration(parent) ? ast.parent(ast.parent(parent) ?? parent) : parent;
    if (!top || ast.parent(top) !== file) return;
    if (Node.Name(nodes.require(parent))?.value !== ref.value) return;
    const range = ast.authoredRange(node);
    if (range.kind !== "authored") return;
    const id = byName.get(sourceText.slice(range.start, range.end));
    if (id === undefined) return;
    const identity = identities.get(id);
    const symbol = checker.getSymbolAtLocation(node);
    if (!identity || !symbol || (symbols.has(id) && symbols.get(id) !== symbol)) {
      throw new Error("Missing or inconsistent provider declaration " + id);
    }
    symbols.set(id, symbol);
    const definition = exports.get(id);
    if (!definition) throw new Error("Unbound provider declaration");
    bindProviderMembers(queries, definition, identity, parent,
      (subject, fact) => write(subject, providerVirtualDeclarationFactKey, fact), setParameter);
    write(parent, providerVirtualDeclarationFactKey, identity);
    write(symbol, providerVirtualDeclarationFactKey, identity);
  });
  if (types.size || functions.size || symbols.size !== identities.size) throw new Error("Incomplete provider declaration binding");
  const families = collectProviderTypeFamilyRenderGroups(declarationModel.exports);
  if (families.size) {
    const owner = checker.getSymbolAtLocation(file);
    const exports = new Map(checker.getExportsOfModule(owner).map(symbol => [checker.getSymbolName(symbol), symbol]));
    for (const { exportName, variants } of families.values()) {
      const symbol = exports.get(exportName);
      if (!symbol) throw new Error("Missing virtual type family export " + exportName);
      write(symbol, providerTypeFamilyFactKey, {
        exportName,
        variants: variants.map(row => {
          const declaration = identities.get(row.id);
          if (!declaration || !row.sourceTypeFamily) throw new Error("Missing virtual type family variant " + row.id);
          return { sourceTypeArgumentCount: row.sourceTypeFamily.typeArgumentCount, declaration };
        }),
      });
    }
  }
  for (const [id, declaration] of identities) {
    const symbol = symbols.get(id);
    if (!symbol) throw new Error("Unbound provider export");
    notify(Object.freeze({ symbol, declaration, sourcePrimitives: Object.freeze(primitives.get(id) ?? []) }));
  }
}

export function materializeExports(
  source: SourceProgramQueries, nodes: NodeDirectory,
  metadata: (document: ProviderDocument) => ProviderVirtualCompilerMetadata | undefined,
  write: SourceAnalysisFactAccess["set"], setParameter: ParameterWriter, notify: (owner: string, item: LinkedExport) => void,
) {
  for (const file of source.getSourceFiles()) {
    const document = source.getProviderDocument(file);
    if (!document) continue;
    const model = metadata(document);
    if (!model) throw new Error("Unregistered provider document");
    linkDocument(source, nodes, file, document, model, write, setParameter, item => notify(document.registrarExtensionId, item));
  }
}
