import type { CompilerExtension, ExtensionFactKey, SourceFactQueries } from "./extension-api.js";
import type { SyntaxQueries } from "./syntax-api.js";
import type { TypeShapeQueries } from "./type-api.js";
import type { ResolvedSourceCallInfo } from "./call-api.js";
export type * from "./call-api.js";
export type * from "./type-api.js";
import type {
  ResolvedSourceIterationInfo, ResolvedSourceCallableCompletionInfo, ResolvedSourceGeneratorInfo,
  ResolvedSourceObjectLiteralElementInfo, ResolvedSourceResourceManagementInfo, ResolvedSourceStorageInfo,
  ResolvedSourceWellKnownSymbolInfo, ResolvedSourceYieldInfo,
} from "./flow-api.js";
export type * from "./flow-api.js";
export type * from "./syntax-api.js";
export * from "./syntax-kinds-api.js";
import type {
  ExtensionEvidence, SourceCallMarkerDeclaration, SourceTypeMarkerDeclaration, SourcePrimitiveFact, SourceSemanticsModule,
} from "./declarations.js";
export type * from "./extension-api.js";
export * from "./provider-api.js";
import type { ProviderDocument, RequiredProviderModuleSpec } from "./provider-api.js";
export { defineExtensionFactKey } from "./extension-api.js";
export type { SourceCallMarkerKind, SourceTypeMarkerKind, SourcePrimitiveKind, SourcePrimitiveDeclaration,
  SourceCallMarkerDeclaration, SourceTypeMarkerDeclaration, SourceSemanticsModule, SourceSemanticsExportDeclaration,
  ProviderDeclarationModel, ProviderExportDeclaration, ProviderSignatureDeclaration, ProviderTypeExpression,
  ProviderMemberDeclaration, ProviderParameterDeclaration, ProviderTypeParameterDeclaration,
  ProviderImportDeclaration, ProviderRequestedExport, SourcePrimitiveFact } from "./declarations.js";

type Option = string | number | boolean | null | readonly Option[] | { readonly [name: string]: Option };

export type Project = {
  readonly currentDirectory: string;
  readonly files: ReadonlyMap<string, string>;
  readonly useCaseSensitiveFileNames: boolean;
  readonly includeBundledLibraries: boolean;
  readonly selectedLibraries?: ReadonlyMap<string, string>;
  readonly extensions?: readonly CompilerExtension[];
  readonly requiredProviderModules?: readonly RequiredProviderModuleSpec[];
} & (
  | { readonly rootFiles: readonly string[]; readonly compilerOptions: Readonly<Record<string, Option>>; readonly configFileName?: never; readonly commandLine?: never }
  | { readonly configFileName: string; readonly rootFiles?: never; readonly compilerOptions?: never; readonly commandLine?: never }
  | { readonly commandLine: readonly string[]; readonly rootFiles?: never; readonly compilerOptions?: never; readonly configFileName?: never }
);

export interface Diagnostic {
  readonly category: number;
  readonly code: number;
  readonly message: string;
  readonly file: Node | undefined;
  readonly fileName: string | undefined;
  readonly loc: { readonly pos: number; readonly end: number };
  readonly related: readonly Diagnostic[];
  readonly chain: readonly Diagnostic[];
}

export interface ExtensionDiagnosticSourceSpan {
  readonly sourceFile: SourceFile;
  readonly pos: number;
  readonly end: number;
}

export interface ExtensionDiagnostic {
  readonly extensionId: string;
  readonly extensionCode: string;
  readonly numericCode: number;
  readonly category: "error" | "warning" | "suggestion";
  readonly message: string;
  readonly publicCode?: string;
  readonly identity?: string;
  readonly nodeOrSpan?: Node | ExtensionDiagnosticSourceSpan;
  readonly evidence?: readonly ExtensionEvidence[];
}

declare const category: unique symbol;
type Reference<Kind extends string> = { readonly [category]: Kind };
export type Node = Reference<"node">;
declare const sourceFile: unique symbol;
export type SourceFile = Node & { readonly [sourceFile]: true; readonly IsDeclarationFile: boolean };
export type Symbol = Reference<"symbol">;
export type Signature = Reference<"signature">;
export type Type = Reference<"type">;

export interface AstReader extends SyntaxQueries {
  ownsNode(reference: object): reference is Node;
  forEachChild(node: Node, visit: (child: Node) => void): void;
  parent(node: Node | undefined): Node | undefined;
  statements(node: Node): readonly Node[];
  imports(file: SourceFile): readonly Node[];
  getSourceText(file: SourceFile): string;
  getFileName(file: SourceFile): string;
  isDeclarationFile(file: SourceFile): boolean;
  typeReferenceName(node: Node): Node | undefined;
  typeArguments(node: Node): readonly Node[];
  callee(node: Node): Node | undefined;
  authoredRange(node: Node | undefined): { readonly kind: "authored"; readonly start: number; readonly end: number }
    | { readonly kind: "synthetic" };
}



export interface SelectedReceiver {
  readonly expression: Node;
  readonly type: Type;
  readonly symbol?: Symbol;
  readonly declaration?: Node;
  readonly valueSymbol?: Symbol;
  readonly valueDeclaration?: Node;
}

interface MemberSelection {
  readonly expression: Node;
  readonly receiver: SelectedReceiver;
  readonly sourceSymbol?: Symbol;
  readonly sourceDeclaration?: Node;
  readonly selectedSymbol?: Symbol;
  readonly selectedDeclaration?: Node;
  readonly selectedReadDeclaration?: Node;
  readonly selectedWriteDeclaration?: Node;
  readonly writable: boolean;
  readonly optionalChain: boolean;
  readonly callCallee: boolean;
}

type AccessTypes =
  | { readonly accessMode: "read" | "delete"; readonly sourceReadType: Type; readonly sourceWriteType?: never }
  | { readonly accessMode: "write"; readonly sourceReadType?: never; readonly sourceWriteType: Type }
  | { readonly accessMode: "read-write"; readonly sourceReadType: Type; readonly sourceWriteType: Type };

export type ResolvedSourcePropertyAccessInfo = MemberSelection & AccessTypes;
export type ResolvedSourceElementAccessInfo = MemberSelection & AccessTypes & {
  readonly argument: { readonly expression: Node; readonly type: Type };
  readonly selectedElementIndex?: number;
};

export interface SelectionQuery<Value> {
  <Stop>(node: Node | undefined, admit: () => Stop | null): Acquisition<Value, Stop>;
  (node: Node | undefined): Value | undefined;
}

export type Acquisition<Value, Stop> =
  | { readonly kind: "complete"; readonly value: Value }
  | { readonly kind: "refused"; readonly stop: Stop }
  | { readonly kind: "unavailable" };

export interface TypeCheckerQueries {
  getSymbolAtLocation(node: Node | undefined): Symbol | undefined;
  getSymbolDeclarations(symbol: Symbol | undefined): readonly Node[];
  getSymbolName(symbol: Symbol | undefined): string;
  getSymbolValueDeclaration(symbol: Symbol | undefined): Node | undefined;
  getPrimarySymbolDeclaration(symbol: Symbol | undefined): Node | undefined;
  getRootSymbols(symbol: Symbol | undefined): readonly Symbol[];
  getTypeOfSymbol(symbol: Symbol | undefined): Type | undefined;
  getDeclaredTypeOfSymbol(symbol: Symbol | undefined): Type | undefined;
  getPropertyOfType(type: Type | undefined, key: string | Symbol): Symbol | undefined;
  getTypeOfPropertyOfType(type: Type | undefined, key: string | Symbol): Type | undefined;
  getAliasedSymbol(symbol: Symbol | undefined): Symbol | undefined;
  getResolvedSymbol(node: Node | undefined): Symbol | undefined;
  getContextualType(node: Node | undefined): Type | undefined;
  getSignatureParameters(signature: Signature | undefined): readonly Symbol[];
  getSignatureThisParameter(signature: Signature | undefined): Symbol | undefined;
  getReturnTypeOfSignature(signature: Signature | undefined): Type | undefined;
  getModuleSymbolFromSpecifier(node: Node | undefined): Symbol | undefined;
  getResolvedExternalModuleSymbol(symbol: Symbol | undefined, dontResolveAlias?: boolean): Symbol | undefined;
  getExportsOfModule(symbol: Symbol | undefined): readonly Symbol[];
  getLexicallyResolvedSymbol(identifier: Node | undefined): Symbol | undefined;
  getWriteTypeOfSymbol(symbol: Symbol | undefined): Type | undefined;
  getSignatureFromDeclaration(declaration: Node | undefined): Signature | undefined;
  getSignatureDeclaration(signature: Signature | undefined): Node | undefined;
  getConstructSignaturesOfType(type: Type | undefined): readonly Signature[];
  getConstantValue(node: Node | undefined): string | number | undefined;
  getTypeFromTypeNode(node: Node | undefined): Type | undefined;
  getTypeSymbol(type: Type | undefined): Symbol | undefined;
  getTypeAliasSymbol(type: Type | undefined): Symbol | undefined;
  getTypeAliasArguments(type: Type | undefined): readonly Type[];
  getTypeOfSymbolAtLocation(symbol: Symbol, node: Node): Type | undefined;
  getResolvedIterationInfo(node: Node | undefined): ResolvedSourceIterationInfo | undefined;
  getResolvedCallableCompletionInfo(node: Node | undefined): ResolvedSourceCallableCompletionInfo | undefined;
  getResolvedGeneratorInfo(node: Node | undefined): ResolvedSourceGeneratorInfo | undefined;
  getResolvedObjectLiteralElementInfo(node: Node | undefined): ResolvedSourceObjectLiteralElementInfo | undefined;
  getResolvedResourceManagementInfo(node: Node | undefined): ResolvedSourceResourceManagementInfo | undefined;
  getResolvedWellKnownSymbolInfo(node: Node | undefined): ResolvedSourceWellKnownSymbolInfo | undefined;
  getResolvedYieldInfo(node: Node | undefined): ResolvedSourceYieldInfo | undefined;
  getResolvedStorageInfo(node: Node | undefined): ResolvedSourceStorageInfo | undefined;
  getTypeAtLocation(node: Node): Type | undefined;
  typeToString(type: Type): string;
  readonly getResolvedCallInfo: SelectionQuery<ResolvedSourceCallInfo>;
  readonly getResolvedPropertyAccessInfo: SelectionQuery<ResolvedSourcePropertyAccessInfo>;
  readonly getResolvedElementAccessInfo: SelectionQuery<ResolvedSourceElementAccessInfo>;
}

export interface SourceFileQueries {
  readonly sourceFile: SourceFile;
  readonly ast: AstReader;
  readonly checker: TypeCheckerQueries;
  readonly typeShape: TypeShapeQueries;
}


interface SourceLookup {
  readonly ast: AstReader;
  getSourceFile(name: string): SourceFile | undefined;
  containsSourceFile(file: Node): file is SourceFile;
  getSourceFileQueries(file: SourceFile): SourceFileQueries;
  getModuleSpecifierText(node: Node): string | undefined;
  getCheckedModulePackage(specifier: Node): { readonly name: string; readonly version: string; readonly subpath: string } | undefined;
  resolveModuleSourceFile(specifier: Node): SourceFile | undefined;
  getProviderDocument(file: SourceFile): ProviderDocument | undefined;
}

export interface SourceProgramQueries extends SourceLookup {
  getSourceFiles(): readonly SourceFile[];
}

export interface CheckedSourceProgram extends SourceLookup {
  readonly sourceFiles: readonly SourceFile[];
  readonly diagnostics: readonly Diagnostic[];
  readonly extensionDiagnostics: readonly ExtensionDiagnostic[];
  readonly checkingEnabled: boolean;
  readonly sourceFacts: SourceFactQueries;
}

export type Compilation =
  | { readonly kind: "program"; readonly program: CheckedSourceProgram }
  | { readonly kind: "invalid-config"; readonly diagnostics: readonly Diagnostic[]; readonly extensionDiagnostics: readonly ExtensionDiagnostic[] };

export declare function checkProject(project: Project): Compilation;

export interface TranspileOptions {
  readonly fileName?: string;
  readonly compilerOptions?: Readonly<Record<string, Option>>;
  readonly reportDiagnostics?: boolean;
}
export interface TranspileOutput {
  readonly diagnostics: readonly Diagnostic[];
  readonly outputText: string;
  readonly sourceMapText?: string;
}
export declare function transpileModule(input: string, options?: TranspileOptions): TranspileOutput;
export declare function transpileDeclaration(input: string, options?: TranspileOptions): TranspileOutput;

export interface BundledLibrarySource {
  readonly name: string;
  readonly path: string;
  readonly text: string;
}

export declare function getBundledLibraryClosure(names: readonly string[]): readonly BundledLibrarySource[];
export declare function formatDiagnostics(issues: readonly Diagnostic[], currentDirectory?: string): string;

export * from "./target-api.js";
export * from "./operation-api.js";
export type { ArgumentPassingMode } from "./declarations.js";

export declare const sourceSemanticsExtensionId: "tsts.source-semantics";
export type ExtensionCanonicalIdentity = {
  readonly module: Symbol;
  readonly moduleSpecifier: string;
  readonly packageName?: string;
  readonly packageVersion?: string;
  readonly subpath: string;
  readonly id: string;
} & (
  | { readonly kind: "module" }
  | { readonly kind: "export"; readonly exportName: string; readonly symbol: Symbol }
);
export declare const canonicalIdentityFactKey: ExtensionFactKey<ExtensionCanonicalIdentity>;
export declare const sourcePrimitiveFactKey: ExtensionFactKey<SourcePrimitiveFact>;
export type SourceMarkerFact = SourceCallMarkerDeclaration | SourceTypeMarkerDeclaration;
export declare const sourceMarkerFactKey: ExtensionFactKey<SourceMarkerFact>;
export declare function sourcePrimitive(
  exportName: string, primitive: SourcePrimitiveFact["kind"], runtimeBase: SourcePrimitiveFact["runtimeBase"],
  signed?: boolean, width?: number,
): import("./declarations.js").SourcePrimitiveDeclaration;
export declare function createSourceSemanticsExtension(input: { readonly modules: readonly SourceSemanticsModule[] }): CompilerExtension;
