import type { ExtensionDiagnostic, Node, Symbol } from "./api.js";
import type { ExtensionFactKey, SourceAnalysisFactAccess } from "./extension-api.js";
import type { ExtensionEvidence, ProviderDeclarationModel, ProviderWellKnownSymbolName, SourcePrimitiveKind } from "./declarations.js";

export const TstsSourceProviderContractVersion = "tsts.source-provider.2";

export interface ProviderIdentity {
  readonly id: string;
  readonly version: string;
  readonly extensionContractVersion: string;
  readonly configHash?: string;
  readonly displayName?: string;
}

export interface ProviderModuleContext {
  readonly containingFile?: string;
  readonly resolutionMode: "none" | "require" | "import";
}

export type ProviderOwnership =
  | { readonly kind: "unowned" }
  | { readonly kind: "owned"; readonly evidence?: readonly ExtensionEvidence[] }
  | { readonly kind: "reject"; readonly diagnostic: ExtensionDiagnostic };

export interface ProviderModuleResolution {
  readonly kind: "virtual";
  readonly moduleSpecifier: string;
  readonly virtualFileName: string;
  readonly providerModuleId: string;
  readonly packageName?: string;
  readonly packageVersion?: string;
  readonly evidence?: readonly ExtensionEvidence[];
}

export interface ProviderDeclarationRequest {
  readonly context: ProviderModuleContext;
  readonly materialization: { readonly kind: "complete" };
}

export interface SourceDeclarationProvider {
  readonly identity: ProviderIdentity;
  readonly declarationMaterialization: "complete";
  ownsModule(specifier: string, context: ProviderModuleContext): ProviderOwnership;
  resolveModule(specifier: string, context: ProviderModuleContext): ProviderModuleResolution | ExtensionDiagnostic;
  getDeclarationModel(module: ProviderModuleResolution, request: ProviderDeclarationRequest): ProviderDeclarationModel | ExtensionDiagnostic;
}

export interface ProviderDocument extends ProviderModuleResolution {
  readonly provider: ProviderIdentity;
  readonly registrarExtensionId: string;
  readonly declarationModel: ProviderDeclarationModel;
  readonly sourceText: string;
}

export interface RequiredProviderModuleSpec {
  readonly specifierPrefix: string;
  readonly providerId?: string;
  readonly message?: string;
}

export type ProviderMemberKey =
  | { readonly kind: "property-key"; readonly name: string }
  | { readonly kind: "well-known-symbol"; readonly name: ProviderWellKnownSymbolName };

export interface ProviderDeclarationIdentity {
  readonly providerId: string;
  readonly providerVersion?: string;
  readonly providerModuleId: string;
  readonly moduleSpecifier: string;
  readonly artifactFileName?: string;
  readonly exportName?: string;
  readonly exportId?: string;
  readonly memberName?: string;
  readonly memberKey?: ProviderMemberKey;
  readonly memberId?: string;
  readonly memberStatic?: boolean;
  readonly signatureId?: string;
}

export interface ProviderVirtualDeclarationFact extends ProviderDeclarationIdentity {
  readonly providerVersion: string;
  readonly artifactFileName: string;
  readonly exportName: string;
  readonly exportId: string;
}

export interface ProviderExportMaterializationContext {
  readonly symbol: Symbol;
  readonly declaration: ProviderVirtualDeclarationFact;
  readonly sourcePrimitives: readonly { readonly node: Node; readonly primitive: SourcePrimitiveKind }[];
  readonly facts: Pick<SourceAnalysisFactAccess, "set">;
}

export declare const providerVirtualDeclarationFactKey: ExtensionFactKey<ProviderVirtualDeclarationFact>;

export interface ProviderTypeFamilyFact {
  readonly exportName: string;
  readonly variants: readonly {
    readonly sourceTypeArgumentCount: number;
    readonly declaration: ProviderVirtualDeclarationFact;
  }[];
}

export declare const providerTypeFamilyFactKey: ExtensionFactKey<ProviderTypeFamilyFact>;
