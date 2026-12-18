import {
  type ProviderDeclarationModel, type ProviderImportDeclaration, type ProviderRequestedExport,
  type ProviderExportDeclaration, type ProviderHeritageDeclaration, type ProviderMemberDeclaration,
  type ProviderSignatureDeclaration, type ProviderParameterDeclaration, type ProviderTypeParameterDeclaration,
  type ProviderTypeFamilyDeclaration, type ProviderPropertyName, type ProviderTypeExpression,
  type ExtensionEvidence, type ArgumentPassingMode,
} from "./declarations.js";

export const providerModelReadFailure = Symbol("provider-model-read-failure");

export type ProviderModelGraphNodeKind =
  | "model"
  | "import"
  | "requested-export"
  | "export"
  | "heritage"
  | "member"
  | "signature"
  | "parameter"
  | "type-parameter"
  | "type";

export interface ProviderModelGraphFrame {
  readonly kind: ProviderModelGraphNodeKind;
  readonly value: unknown;
  readonly depth: number;
  readonly path: string;
  readonly exit?: true;
  readonly arrayExit?: true;
  readonly complexityArray?: true;
}

export interface ProviderDeclarationModelGraphMetrics {
  readonly physicalNodeAndArrayEntryCount: number;
  readonly physicalScalarCodeUnitCount: number;
  readonly expandedSemanticNodeAndArrayEntryCount: number;
  readonly expandedSemanticScalarCodeUnitCount: number;
}

export type ProviderDeclarationModelGraphValidation =
  | {
    readonly kind: "valid";
    readonly model: ProviderDeclarationModel;
    readonly metrics: ProviderDeclarationModelGraphMetrics;
  }
  | {
    readonly kind: "invalid";
    readonly reason: "shape" | "cycle" | "depth" | "complexity";
    readonly path: string;
    readonly firstPath?: string;
    readonly depth: number;
    readonly limit?: number;
  };

export type InvalidProviderDeclarationModelGraphValidation = Extract<
  ProviderDeclarationModelGraphValidation,
  { readonly kind: "invalid" }
>;

type ProviderModelContractRecord =
  | ProviderDeclarationModel
  | ProviderImportDeclaration
  | ProviderRequestedExport
  | ProviderExportDeclaration
  | ProviderHeritageDeclaration
  | ProviderMemberDeclaration
  | ProviderSignatureDeclaration
  | ProviderParameterDeclaration
  | ProviderTypeParameterDeclaration
  | ProviderTypeFamilyDeclaration
  | Exclude<ProviderPropertyName, string>
  | ProviderTypeExpression;

type KeysOfProviderModelContract<T> = T extends unknown ? keyof T : never;
export type ProviderModelFieldName = Extract<KeysOfProviderModelContract<ProviderModelContractRecord>, string>;

const providerModelFieldNameRecord = {
  moduleSpecifier: true,
  providerModuleId: true,
  imports: true,
  exports: true,
  evidence: true,
  defaultImport: true,
  namespaceImport: true,
  typeOnly: true,
  namedImports: true,
  exportedName: true,
  localName: true,
  kind: true,
  id: true,
  name: true,
  exportName: true,
  exportKind: true,
  sourceTypeFamily: true,
  documentation: true,
  accessibility: true,
  type: true,
  typeParameters: true,
  heritage: true,
  members: true,
  signatures: true,
  typeArgumentCount: true,
  static: true,
  readonly: true,
  optional: true,
  parameters: true,
  returnType: true,
  passingMode: true,
  rest: true,
  defaultType: true,
  variance: true,
  constraints: true,
  value: true,
  typeArguments: true,
  elementType: true,
  elementTypes: true,
  types: true,
  text: true,
} as const satisfies Record<ProviderModelFieldName, true>;

export const providerModelFieldNames = new Set<ProviderModelFieldName>(
  Object.keys(providerModelFieldNameRecord) as ProviderModelFieldName[],
);

function providerModelFields(...fields: readonly ProviderModelFieldName[]): ReadonlySet<ProviderModelFieldName> {
  return new Set(fields);
}

export const providerModelShapeFields = {
  model: providerModelFields("moduleSpecifier", "providerModuleId", "imports", "exports", "evidence"),
  import: providerModelFields("moduleSpecifier", "defaultImport", "namespaceImport", "typeOnly", "namedImports"),
  requestedExport: providerModelFields("exportedName", "localName", "kind"),
  export: providerModelFields(
    "id", "name", "kind", "exportName", "exportKind", "sourceTypeFamily",
    "documentation", "type", "typeParameters", "heritage", "members", "signatures",
  ),
  heritage: providerModelFields("kind", "type"),
  member: providerModelFields("id", "kind", "name", "static", "readonly", "optional", "documentation", "type", "signatures"),
  signature: providerModelFields("id", "name", "documentation", "accessibility", "parameters", "returnType", "typeParameters"),
  parameter: providerModelFields("name", "passingMode", "optional", "rest", "type", "defaultType"),
  typeParameter: providerModelFields("name", "variance", "constraints", "defaultType"),
  typeFamily: providerModelFields("exportName", "typeArgumentCount"),
  propertyIdentifier: providerModelFields("kind", "text"),
  propertyNumber: providerModelFields("kind", "value"),
  propertySymbol: providerModelFields("kind", "name"),
  anyProperty: providerModelFields("kind", "text", "value", "name"),
  scalarType: providerModelFields("kind"),
  literalType: providerModelFields("kind", "value"),
  namedType: providerModelFields("kind", "name"),
  sourceGlobalType: providerModelFields("kind", "name", "typeArguments"),
  arrayType: providerModelFields("kind", "elementType"),
  tupleType: providerModelFields("kind", "elementTypes"),
  compositeType: providerModelFields("kind", "types"),
  functionType: providerModelFields("kind", "id", "parameters", "returnType", "typeParameters"),
  providerRefType: providerModelFields("kind", "moduleSpecifier", "exportName", "localName", "namespaceImport", "typeArguments"),
  anyType: providerModelFields(
    "kind", "value", "name", "typeArguments", "id",
    "elementType", "elementTypes", "types", "parameters", "returnType", "typeParameters",
    "moduleSpecifier", "exportName", "localName", "namespaceImport",
  ),
} as const;

export interface ProviderModelReadContext {
  readonly fields: WeakMap<object, Map<ProviderModelFieldName, unknown>>;
  readonly fieldNames: WeakMap<object, readonly ProviderModelFieldName[]>;
  readonly chargedScalarFields: WeakMap<object, Set<ProviderModelFieldName>>;
  readonly arrays: WeakMap<object, readonly unknown[]>;
  readonly arrayTraversal: WeakMap<object, Map<ProviderModelGraphNodeKind, ProviderModelArrayTraversalState>>;
  readonly physicalNodes: WeakSet<object>;
  readonly semanticScalarUsage: WeakMap<object, Map<ProviderModelGraphNodeKind, ProviderModelSemanticScalarUsage>>;
  evidenceCaptured: boolean;
  evidenceSnapshot: readonly ExtensionEvidence[] | undefined;
  physicalNodeAndArrayEntryCount: number;
  totalScalarCodeUnitCount: number;
  traversalMode: "physical" | "complexity";
  currentSemanticNode: object | undefined;
  currentSemanticNodeKind: ProviderModelGraphNodeKind | undefined;
  currentPath: string;
  currentDepth: number;
  failure: InvalidProviderDeclarationModelGraphValidation | undefined;
}

interface ProviderModelSemanticScalarUsage {
  readonly fieldsByRecord: WeakMap<object, Set<ProviderModelFieldName>>;
  totalCodeUnits: number;
}

interface ProviderModelArrayTraversalState {
  activePath: string | undefined;
  complete: boolean;
}

export interface ProviderModelSnapshotContext {
  readonly reads: ProviderModelReadContext;
  readonly nodes: WeakMap<object, Map<ProviderModelGraphNodeKind, unknown>>;
  readonly arrays: WeakMap<object, Map<ProviderModelGraphNodeKind, readonly unknown[]>>;
  readonly propertyNames: WeakMap<object, ProviderPropertyName>;
  readonly typeFamilies: WeakMap<object, ProviderTypeFamilyDeclaration>;
}

const passingModes: ReadonlySet<string> = new Set([
  "by-value",
  "byref-readonly",
  "byref-readwrite",
  "byref-writeonly-must-init",
  "borrow-shared",
  "borrow-mut",
  "move",
] satisfies ArgumentPassingMode[]);

export function isArgumentPassingMode(value: unknown): value is ArgumentPassingMode {
  return typeof value === "string" && passingModes.has(value);
}
