import {
  type ProviderTypeExpression, type ProviderParameterDeclaration, type ProviderExportDeclaration,
  type ProviderMemberDeclaration, type SourcePrimitiveKind,
} from "./declarations.js";

type ProviderFunctionTypeExpression = Extract<ProviderTypeExpression, { readonly kind: "function" }>;

export interface ProviderRenderedFunctionSignature {
  readonly marker: number;
  readonly exportId: string;
  readonly memberId?: string;
  readonly memberStatic?: boolean;
  readonly signatureId: string;
  readonly parameters: readonly ProviderParameterDeclaration[];
}

const providerFunctionMarkerPrefix = "/*@tsts-provider-function:";
const providerFunctionMarkerSuffix = "*/";

export function createProviderRenderedFunctionSignature(
  declaration: ProviderExportDeclaration,
  member: ProviderMemberDeclaration | undefined,
  signature: ProviderFunctionTypeExpression,
  marker: number,
): ProviderRenderedFunctionSignature {
  return Object.freeze({
    marker,
    exportId: declaration.id,
    ...(member === undefined ? {} : { memberId: member.id, memberStatic: member.static === true }),
    signatureId: signature.id,
    parameters: signature.parameters,
  });
}

export function renderProviderFunctionSignatureMarker(marker: number): string {
  if (!Number.isSafeInteger(marker) || marker < 0) {
    throw new Error("Provider function signature marker must be a non-negative safe integer.");
  }
  return `${providerFunctionMarkerPrefix}${marker}${providerFunctionMarkerSuffix}`;
}

export interface ProviderRenderedSourcePrimitive {
  readonly marker: number;
  readonly exportId: string;
  readonly primitive: SourcePrimitiveKind;
}

const markerPrefix = "/*@tsts-provider-primitive:";
const markerSuffix = "*/";

export function renderProviderSourcePrimitiveMarker(marker: number): string {
  if (!Number.isSafeInteger(marker) || marker < 0) {
    throw new Error("Provider source-primitive marker must be a non-negative safe integer.");
  }
  return `${markerPrefix}${marker}${markerSuffix}`;
}

export interface ProviderVirtualCompilerMetadata {
  readonly directDeclarations: readonly {
    readonly id: string;
    readonly localName: string;
  }[];
  readonly renderedFunctionSignatures: readonly ProviderRenderedFunctionSignature[];
  readonly renderedSourcePrimitives: readonly ProviderRenderedSourcePrimitive[];
}
