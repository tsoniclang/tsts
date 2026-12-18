import type { CompilerExtension, ExtensionFactKey, SourceFactQueries } from "./extension-api.js";
import type {
  ExtensionEvidence, SourceCallMarkerDeclaration, SourceTypeMarkerDeclaration, SourcePrimitiveFact, SourceSemanticsModule,
} from "./declarations.js";
export type * from "./extension-api.js";
export * from "./provider-api.js";
import type { ProviderDocument } from "./provider-api.js";
export { defineExtensionFactKey } from "./extension-api.js";
export type { SourceCallMarkerKind, SourceTypeMarkerKind, SourcePrimitiveKind, SourcePrimitiveDeclaration,
  SourceCallMarkerDeclaration, SourceTypeMarkerDeclaration, SourceSemanticsModule, SourceSemanticsExportDeclaration,
  ProviderDeclarationModel, ProviderExportDeclaration, ProviderSignatureDeclaration, ProviderTypeExpression,
  ProviderMemberDeclaration, ProviderParameterDeclaration, ProviderTypeParameterDeclaration,
  ProviderImportDeclaration, ProviderRequestedExport } from "./declarations.js";

type Option = string | number | boolean | null | readonly Option[] | { readonly [name: string]: Option };

export type Project = {
  readonly currentDirectory: string;
  readonly files: ReadonlyMap<string, string>;
  readonly useCaseSensitiveFileNames: boolean;
  readonly includeBundledLibraries: boolean;
  readonly selectedLibraries?: ReadonlyMap<string, string>;
  readonly extensions?: readonly CompilerExtension[];
} & (
  | { readonly rootFiles: readonly string[]; readonly compilerOptions: Readonly<Record<string, Option>>; readonly configFileName?: never }
  | { readonly configFileName: string; readonly rootFiles?: never; readonly compilerOptions?: never }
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

export interface ExtensionDiagnostic {
  readonly extensionId: string;
  readonly extensionCode: string;
  readonly numericCode: number;
  readonly category: "error" | "warning" | "message" | "suggestion";
  readonly message: string;
  readonly node?: Node;
  readonly evidence?: readonly ExtensionEvidence[];
}

declare const category: unique symbol;
type Reference<Kind extends string> = { readonly [category]: Kind };
export type Node = Reference<"node">;
export type SymbolReference = Reference<"symbol">;
export type Signature = Reference<"signature">;
export type Type = Reference<"type">;

type Predicate = (node: Node | undefined) => boolean;
export interface AstReader {
  readonly is: {
    readonly IsIdentifier: Predicate;
    readonly IsVariableDeclaration: Predicate;
    readonly IsCallExpression: Predicate;
    readonly IsPropertyAccessExpression: Predicate;
    readonly IsElementAccessExpression: Predicate;
    readonly IsNonNullExpression: Predicate;
    readonly IsSatisfiesExpression: Predicate;
    readonly IsTypeQueryNode: Predicate;
    readonly IsTypeOfExpression: Predicate;
    readonly IsThrowStatement: Predicate;
    readonly IsStringLiteral: Predicate;
    readonly IsTypeReferenceNode: Predicate;
    readonly IsImportTypeNode: Predicate;
  };
  forEachChild(node: Node, visit: (child: Node) => void): void;
  parent(node: Node): Node | undefined;
  statements(node: Node): readonly Node[];
  imports(file: Node): readonly Node[];
  getSourceText(file: Node): string;
  getFileName(file: Node): string;
  isDeclarationFile(file: Node): boolean;
  typeReferenceName(node: Node): Node | undefined;
  typeArguments(node: Node): readonly Node[];
  callee(node: Node): Node | undefined;
  authoredRange(node: Node | undefined): { readonly kind: "authored"; readonly start: number; readonly end: number }
    | { readonly kind: "unavailable" };
}

export interface CallSelection {
  readonly call: Node;
  readonly optionalChain: boolean;
  readonly signature: Signature;
  readonly callee: { readonly expression: Node; readonly selectedDeclaration: Node | undefined };
  readonly parameters: readonly SymbolReference[];
  readonly sourceArguments: readonly Node[];
  readonly arguments: readonly {
    readonly parameterIndex: number;
    readonly sourceArgumentIndex: number;
    readonly effectiveArgumentIndex: number;
  }[];
}

export interface MemberSelection {
  readonly accessMode: "read" | "write" | "read-write";
  readonly selectedReadDeclaration: Node | undefined;
  readonly selectedWriteDeclaration: Node | undefined;
}

export type Acquisition<Value, Stop> =
  | { readonly kind: "complete"; readonly value: Value }
  | { readonly kind: "refused"; readonly stop: Stop }
  | { readonly kind: "unavailable" };

export interface Checker {
  getSymbolAtLocation(node: Node | undefined): SymbolReference | undefined;
  getSymbolDeclarations(symbol: SymbolReference): readonly Node[];
  getAliasedSymbol(symbol: SymbolReference): SymbolReference | undefined;
  getExportsOfModule(symbol: SymbolReference): readonly { readonly name: string; readonly symbol: SymbolReference }[];
  getSignatureDeclaration(signature: Signature): Node | undefined;
  getTypeAtLocation(node: Node): Type | undefined;
  typeToString(type: Type): string;
  acquireResolvedCall<Stop>(node: Node | undefined, admit: () => Stop | null): Acquisition<CallSelection, Stop>;
  acquireMember<Stop>(node: Node, admit: () => Stop | null): Acquisition<MemberSelection, Stop>;
}

export interface SourceFileQueries {
  readonly sourceFile: Node;
  readonly ast: AstReader;
  readonly checker: Checker;
}

export interface SourceProgramQueries {
  readonly sourceFiles: readonly Node[];
  readonly ast: AstReader;
  getSourceFile(name: string): Node | undefined;
  containsSourceFile(file: Node): boolean;
  getSourceFileQueries(file: Node): SourceFileQueries;
  getModuleSpecifierText(node: Node): string | undefined;
  getCheckedModulePackage(specifier: Node): { readonly name: string; readonly version: string; readonly subpath: string } | undefined;
  resolveModuleSourceFile(specifier: Node): Node | undefined;
  getProviderDocument(file: Node): ProviderDocument | undefined;
}

export interface CheckedSourceProgram extends SourceProgramQueries {
  readonly diagnostics: readonly Diagnostic[];
  readonly extensionDiagnostics: readonly ExtensionDiagnostic[];
  readonly checkingEnabled: boolean;
  readonly sourceFacts?: SourceFactQueries;
}

export type Compilation =
  | { readonly kind: "program"; readonly program: CheckedSourceProgram }
  | { readonly kind: "invalid-config"; readonly diagnostics: readonly Diagnostic[]; readonly extensionDiagnostics: readonly ExtensionDiagnostic[] };

export declare function checkProject(project: Project): Compilation;

export declare const sourceSemanticsExtensionId: "tsts.source-semantics";
export declare const sourcePrimitiveFactKey: ExtensionFactKey<SourcePrimitiveFact>;
export declare const sourceCallMarkerFactKey: ExtensionFactKey<SourceCallMarkerDeclaration>;
export declare const sourceTypeMarkerFactKey: ExtensionFactKey<SourceTypeMarkerDeclaration>;
export declare function createSourceSemanticsExtension(input: { readonly modules: readonly SourceSemanticsModule[] }): CompilerExtension;
