export type ArgumentPassingMode = "by-value" | "byref-readonly" | "byref-readwrite" | "byref-writeonly-must-init" | "borrow-shared" | "borrow-mut" | "move";
export type ProviderWellKnownSymbolName = "asyncDispose" | "asyncIterator" | "dispose" | "hasInstance" | "isConcatSpreadable" | "iterator" | "match" | "matchAll" | "replace" | "search" | "species" | "split" | "toPrimitive" | "toStringTag" | "unscopables";

export type SourcePrimitiveKind =
  | "bool"
  | "char"
  | "int8"
  | "uint8"
  | "int16"
  | "uint16"
  | "int32"
  | "uint32"
  | "int64"
  | "uint64"
  | "native-int"
  | "native-uint"
  | "float16"
  | "float32"
  | "float64"
  | "decimal"
  | "int128"
  | "uint128";

export type SourceCallMarkerKind =
  | "write-only-reference"
  | "read-write-reference"
  | "read-only-reference"
  | "shared-borrow"
  | "mutable-borrow"
  | "move"
  | "struct"
  | "field"
  | "attribute"
  | "default-value"
  | "address-of"
  | "allocate"
  | "load"
  | "store"
  | "equal-pointer"
  | "hash-pointer"
  | "bind-pointer"
  | "project-pointer"
  | "bind-raw-pointer"
  | "equal-raw-pointer"
  | "hash-raw-pointer"
  | "memory-value-layout"
  | "memory-array-layout"
  | "memory-field-layout"
  | "memory-field-binding"
  | "memory-record-binding"
  | "memory-size"
  | "memory-alignment"
  | "memory-stride"
  | "memory-field-offset"
  | "js-string";

export type SourceTypeMarkerKind =
  | "pointer"
  | "function-pointer"
  | "raw-pointer"
  | "fixed-array"
  | "js-string";

export interface SourcePrimitiveFact {
  readonly kind: SourcePrimitiveKind;
  readonly signed?: boolean;
  readonly width?: number;
  readonly runtimeBase: "boolean" | "number" | "bigint" | "string" | "object";
}

export type SourceSemanticsModuleCapability = "primitive" | "call-marker" | "type-marker";

export interface SourceSemanticsModuleIdentity {
  readonly moduleSpecifier: string;
  readonly packageName?: string;
  readonly packageVersion?: string;
  readonly subpath?: string;
  readonly capabilities?: readonly SourceSemanticsModuleCapability[];
}

export interface SourceSemanticsModule extends SourceSemanticsModuleIdentity {
  readonly exports: readonly SourceSemanticsExportDeclaration[];
}

export type SourceSemanticsExportDeclaration =
  | SourcePrimitiveDeclaration
  | SourceCallMarkerDeclaration
  | SourceTypeMarkerDeclaration;

export interface SourcePrimitiveDeclaration extends Omit<SourcePrimitiveFact, "kind"> {
  readonly kind: "source-primitive";
  readonly exportName: string;
  readonly primitive: SourcePrimitiveKind;
}

export interface SourceCallMarkerDeclaration {
  readonly kind: "call-marker";
  readonly exportName: string;
  readonly marker: SourceCallMarkerKind;
}

export interface SourceTypeMarkerDeclaration {
  readonly kind: "type-marker";
  readonly exportName: string;
  readonly marker: SourceTypeMarkerKind;
}

export type EvidenceValue = string | number | boolean | null | readonly EvidenceValue[]
  | { readonly [field: string]: EvidenceValue };

export interface ExtensionEvidence {
  readonly message: string;
  readonly details?: EvidenceValue;
}

export type ProviderImportRequestKind = "type" | "value" | "unknown";

export interface ProviderRequestedExport {
  readonly exportedName: string;
  readonly localName?: string | undefined;
  readonly kind?: ProviderImportRequestKind | undefined;
}

export type ProviderDeclarationKind = "type" | "value" | "namespace" | "function" | "class" | "interface" | "enum";

export type ProviderExportKind = "named" | "default";

export interface ProviderTypeFamilyDeclaration {
  readonly exportName: string;
  readonly typeArgumentCount: number;
}

export type ProviderPropertyName =
  | string
  | { readonly kind: "identifier"; readonly text: string }
  | { readonly kind: "string-literal"; readonly text: string }
  | { readonly kind: "number-literal"; readonly value: number }
  | { readonly kind: "well-known-symbol"; readonly name: ProviderWellKnownSymbolName };

export interface ProviderTypeParameterDeclaration {
  readonly name: string;
  readonly constraints?: readonly ProviderTypeExpression[];
  readonly defaultType?: ProviderTypeExpression;
  readonly variance?: "in" | "out" | "invariant";
}

export type ProviderTypeExpression =
  | { readonly kind: "any" }
  | { readonly kind: "unknown" }
  | { readonly kind: "void" }
  | { readonly kind: "never" }
  | { readonly kind: "undefined" }
  | { readonly kind: "boolean" }
  | { readonly kind: "string" }
  | { readonly kind: "number" }
  | { readonly kind: "bigint" }
  | { readonly kind: "object" }
  | { readonly kind: "source-primitive"; readonly name: SourcePrimitiveKind }
  | { readonly kind: "source-global"; readonly name: string; readonly typeArguments?: readonly ProviderTypeExpression[] }
  | { readonly kind: "type-parameter"; readonly name: string }
  | { readonly kind: "array"; readonly elementType: ProviderTypeExpression }
  | { readonly kind: "tuple"; readonly elementTypes: readonly ProviderTypeExpression[] }
  | { readonly kind: "union"; readonly types: readonly ProviderTypeExpression[] }
  | { readonly kind: "intersection"; readonly types: readonly ProviderTypeExpression[] }
  | {
      readonly kind: "function";
      readonly id: string;
      readonly parameters: readonly ProviderParameterDeclaration[];
      readonly returnType: ProviderTypeExpression;
      readonly typeParameters?: readonly ProviderTypeParameterDeclaration[];
    }
  | { readonly kind: "literal"; readonly value: string | number | boolean | null }
  | { readonly kind: "bigint-literal"; readonly value: string }
  | { readonly kind: "provider-ref"; readonly moduleSpecifier: string; readonly exportName: string; readonly localName?: string; readonly namespaceImport?: string; readonly typeArguments?: readonly ProviderTypeExpression[] };

export interface ProviderParameterDeclaration {
  readonly name: string;
  readonly type: ProviderTypeExpression;
  readonly passingMode?: ArgumentPassingMode;
  readonly optional?: boolean;
  readonly rest?: boolean;
  readonly defaultType?: ProviderTypeExpression;
}

export interface ProviderSignatureDeclaration {
  readonly id: string;
  readonly name?: string;
  readonly accessibility?: "public" | "protected" | "protected-internal";
  readonly parameters: readonly ProviderParameterDeclaration[];
  readonly returnType?: ProviderTypeExpression;
  readonly typeParameters?: readonly ProviderTypeParameterDeclaration[];
  readonly documentation?: string;
}

export interface ProviderMemberDeclaration {
  readonly id: string;
  readonly name: ProviderPropertyName;
  readonly kind: "method" | "constructor" | "property" | "field" | "indexer";
  readonly static?: boolean;
  readonly readonly?: boolean;
  readonly optional?: boolean;
  readonly type?: ProviderTypeExpression;
  readonly signatures?: readonly ProviderSignatureDeclaration[];
  readonly documentation?: string;
}

export interface ProviderExportDeclaration {
  readonly id: string;
  readonly name: string;
  readonly exportName?: string;
  readonly exportKind?: ProviderExportKind;
  readonly sourceTypeFamily?: ProviderTypeFamilyDeclaration;
  readonly kind: ProviderDeclarationKind;
  readonly type?: ProviderTypeExpression;
  readonly typeParameters?: readonly ProviderTypeParameterDeclaration[];
  readonly heritage?: readonly ProviderHeritageDeclaration[];
  readonly members?: readonly ProviderMemberDeclaration[];
  readonly signatures?: readonly ProviderSignatureDeclaration[];
  readonly documentation?: string;
}

export interface ProviderImportDeclaration {
  readonly moduleSpecifier: string;
  readonly defaultImport?: string;
  readonly namedImports?: readonly ProviderRequestedExport[];
  readonly namespaceImport?: string;
  readonly typeOnly?: boolean;
}

export interface ProviderHeritageDeclaration {
  readonly kind: "extends" | "implements";
  readonly type: ProviderTypeExpression;
}

export interface ProviderDeclarationModel {
  readonly moduleSpecifier: string;
  readonly providerModuleId: string;
  readonly imports?: readonly ProviderImportDeclaration[];
  readonly exports: readonly ProviderExportDeclaration[];
  readonly evidence?: readonly ExtensionEvidence[];
}
