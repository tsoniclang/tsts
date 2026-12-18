import type { ExtensionDiagnostic, Node, Signature, SourceProgramQueries, Symbol, Type } from "./api.js";
import type { ExtensionEvidence } from "./declarations.js";
import type { ProviderDocument, ProviderExportMaterializationContext, SourceDeclarationProvider } from "./provider-api.js";
export type { ExtensionEvidence } from "./declarations.js";

export type ExtensionFactSubject = Node | Symbol | Signature | Type;

export interface ExtensionFactKeyOptions<Value> {
  readonly extensionId: string;
  readonly name: string;
  readonly snapshot: (value: Value) => Value;
  readonly equals?: (left: Value, right: Value) => boolean;
}

export interface ExtensionFactKey<Value> extends ExtensionFactKeyOptions<Value> {
  readonly id: string;
  readonly equals: (left: Value, right: Value) => boolean;
}

export declare function defineExtensionFactKey<Value>(options: ExtensionFactKeyOptions<Value>): ExtensionFactKey<Value>;

export interface ExtensionFactEntry<Value> {
  readonly key: ExtensionFactKey<Value>;
  readonly value: Value;
  readonly evidence: readonly ExtensionEvidence[];
}

export type ExtensionFactWriteResult = "inserted" | "idempotent" | "conflict" | "sealed" | "invalid-subject";

export interface ExtensionFactReader {
  get<Value>(subject: ExtensionFactSubject | undefined, key: ExtensionFactKey<Value>): Value | undefined;
  getEntry<Value>(subject: ExtensionFactSubject | undefined, key: ExtensionFactKey<Value>): ExtensionFactEntry<Value> | undefined;
  has<Value>(subject: ExtensionFactSubject | undefined, key: ExtensionFactKey<Value>): boolean;
}

export interface SourceAnalysisFactAccess extends ExtensionFactReader {
  set<Value>(subject: ExtensionFactSubject, key: ExtensionFactKey<Value>, value: NoInfer<Value>,
    evidence?: readonly ExtensionEvidence[]): ExtensionFactWriteResult;
}

export interface PublishedFact {
  readonly key: { readonly id: string; readonly name: string; readonly extensionId: string };
  readonly evidence: readonly ExtensionEvidence[];
}

export interface ReadonlySourceFactResolver {
  getFact<Value>(subject: ExtensionFactSubject | undefined, key: ExtensionFactKey<Value>): Value | undefined;
  getFacts(subject: ExtensionFactSubject | undefined): readonly PublishedFact[];
  getVirtualDeclarationDocument(uriOrFileName: string): ProviderDocument | undefined;
}

export interface SourceFactQueries extends ReadonlySourceFactResolver {
  getFactEntry<Value>(subject: ExtensionFactSubject | undefined, key: ExtensionFactKey<Value>): ExtensionFactEntry<Value> | undefined;
}

export interface ExtensionFactResolution<Value> {
  readonly value: Value;
  readonly evidence?: readonly ExtensionEvidence[];
}

export interface ExtensionDiagnosticWriter {
  append(diagnostic: ExtensionDiagnostic): boolean;
}

export interface ExtensionFactResolverContext {
  readonly facts: ExtensionFactReader;
  readonly diagnostics: ExtensionDiagnosticWriter;
}

export type ExtensionFactResolverCallback<Value> = (
  subject: ExtensionFactSubject, context: ExtensionFactResolverContext,
) => ExtensionFactResolution<Value> | undefined;

export interface ExtensionInitializeContext {
  readonly diagnostics: ExtensionDiagnosticWriter;
  registerSourceDeclarationProvider(provider: SourceDeclarationProvider): boolean;
  registerFactResolver<Value>(key: ExtensionFactKey<Value>, resolver: ExtensionFactResolverCallback<Value>): void;
}

export interface SourceAnalysisContext {
  readonly source: SourceProgramQueries;
  readonly facts: SourceAnalysisFactAccess;
  readonly factResolver: {
    getVirtualDeclarationDocument(uriOrFileName: string): ProviderDocument | undefined;
    resolve<Value>(subject: ExtensionFactSubject, key: ExtensionFactKey<Value>): Value | undefined;
  };
  readonly diagnostics: ExtensionDiagnosticWriter;
}

export interface CompilerExtensionIdentity {
  readonly id: string;
  readonly version: string;
  readonly diagnosticRange?: { readonly start: number; readonly end: number };
}

export interface CompilerExtension {
  readonly identity: CompilerExtensionIdentity;
  readonly dependencies?: {
    readonly dependsOn?: readonly string[];
    readonly runsAfter?: readonly string[];
  };
  readonly initialize?: (context: ExtensionInitializeContext) => void;
  readonly providerExportMaterialized?: (context: ProviderExportMaterializationContext) => void;
  readonly analyzeSource?: (context: SourceAnalysisContext) => void;
}
