import type { Node, Symbol, Signature, Type } from "./api.js";

export interface TypeIndexInfo {
  readonly keyType: Type | undefined;
  readonly valueType: Type | undefined;
  readonly readonly: boolean;
  readonly declaration: Node | undefined;
  readonly symbol: Symbol | undefined;
  readonly components: readonly Node[];
}

export interface TypePropertyInfo {
  readonly symbol: Symbol;
  readonly rootSymbols: readonly Symbol[];
  readonly name: string;
  readonly type: Type;
  readonly optional: boolean;
  readonly readonly: boolean;
}

export interface TypeTupleElementInfo {
  readonly type: Type;
  readonly elementKind: "required" | "optional" | "rest" | "variadic";
  readonly declaration?: Node;
}

export interface TypeSignatureParameterInfo {
  readonly sourceSymbol: Symbol;
  readonly type: Type;
  readonly parameterKind: "required" | "optional" | "rest";
  readonly declaration?: Node;
}

export interface TypeSignatureThisParameterInfo {
  readonly symbol: Symbol;
  readonly type: Type;
  readonly declaration?: Node;
}

type Maybe = Type | undefined;

export interface TypeShapeQueries {
  getConstantValue(node: Node | undefined): string | number | undefined;
  getReturnTypeOfSignature(signature: Signature | undefined): Maybe;
  couldContainTypeVariables(type: Maybe): boolean;
  getNumericLiteralTypeValue(type: Maybe): number | bigint | undefined;
  isAny(type: Maybe): boolean;
  isUnknown(type: Maybe): boolean;
  isNever(type: Maybe): boolean;
  isVoidLike(type: Maybe): boolean;
  isNullish(type: Maybe): boolean;
  isStringLike(type: Maybe): boolean;
  isNumberLike(type: Maybe): boolean;
  isBooleanLike(type: Maybe): boolean;
  isBigIntLike(type: Maybe): boolean;
  isSymbolLike(type: Maybe): boolean;
  isUnion(type: Maybe): boolean;
  isIntersection(type: Maybe): boolean;
  isTypeReference(type: Maybe): boolean;
  isTuple(type: Maybe): boolean;
  isArrayLike(type: Maybe): boolean;
  isTypeIdenticalTo(left: Maybe, right: Maybe): boolean;
  getUnionOrIntersectionTypes(type: Maybe): readonly Type[];
  getTypeReferenceTarget(type: Maybe): Maybe;
  getTypeArguments(type: Maybe): readonly Type[];
  getSubstitutionBaseType(type: Maybe): Maybe;
  getTupleElementTypes(type: Maybe): readonly Type[];
  getTupleElementInfos(type: Maybe): readonly TypeTupleElementInfo[];
  getPropertyInfos(type: Maybe): readonly TypePropertyInfo[];
  getCallSignatures(type: Maybe): readonly Signature[];
  getConstructSignatures(type: Maybe): readonly Signature[];
  getSignatureParameterInfos(signature: Signature | undefined): readonly TypeSignatureParameterInfo[];
  getSignatureThisParameterInfo(signature: Signature | undefined): TypeSignatureThisParameterInfo | undefined;
  getIndexInfos(type: Maybe): readonly TypeIndexInfo[];
  getApparentType(type: Maybe): Maybe;
  getWidenedType(type: Maybe): Maybe;
  removeMissingOrUndefined(type: Maybe): Maybe;
}
