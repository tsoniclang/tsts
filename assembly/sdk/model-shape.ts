import {
  type ProviderMemberDeclaration, type ProviderSignatureDeclaration, type ProviderParameterDeclaration,
  type ProviderTypeParameterDeclaration, type ProviderTypeExpression, type ProviderPropertyName,
  type SourcePrimitiveKind, type ProviderWellKnownSymbolName,
} from "./declarations.js";
import {
  isIdentifierText, isHostOwnedProviderVirtualFileName,
} from "./model-names.js";
import {
  isArgumentPassingMode,
} from "./model-fields.js";

export function isValidProviderMemberDeclaration(value: ProviderMemberDeclaration): boolean {
  return value.id.length > 0
    && (value.kind === "constructor" || isValidProviderPropertyName(value.name))
    && (value.kind === "constructor" || (value.signatures ?? []).every(signature => signature.accessibility === undefined))
    && hasRequiredProviderMemberShape(value)
    && hasNoUnrenderedProviderMemberShape(value)
    && (value.type === undefined || isValidProviderTypeExpression(value.type))
    && (value.signatures ?? []).every(isValidProviderSignatureDeclaration);
}

export function isValidProviderEnumMemberDeclaration(value: ProviderMemberDeclaration): boolean {
  return value.id.length > 0
    && (value.kind === "property" || value.kind === "field")
    && isValidProviderPropertyName(value.name)
    && value.static !== true
    && value.readonly !== true
    && value.optional !== true
    && value.type === undefined
    && (value.signatures?.length ?? 0) === 0;
}

export function isValidProviderNamespaceMemberDeclaration(value: ProviderMemberDeclaration): boolean {
  return value.id.length > 0
    && isValidProviderNamespaceMemberName(value.name)
    && (value.kind === "method" || value.kind === "property" || value.kind === "field")
    && hasRequiredProviderMemberShape(value)
    && hasNoUnrenderedProviderNamespaceMemberShape(value)
    && (value.type === undefined || isValidProviderTypeExpression(value.type))
    && (value.signatures ?? []).every(signature =>
      signature.accessibility === undefined && isValidProviderSignatureDeclaration(signature));
}

function hasNoUnrenderedProviderMemberShape(value: ProviderMemberDeclaration): boolean {
  switch (value.kind) {
    case "constructor":
      return value.static !== true
        && value.readonly !== true
        && value.optional !== true
        && value.type === undefined;
    case "method":
      return value.readonly !== true
        && value.optional !== true
        && value.type === undefined;
    case "property":
    case "field":
      return (value.signatures?.length ?? 0) === 0;
    case "indexer":
      return value.static !== true
        && value.optional !== true
        && value.type === undefined;
  }
}

function hasNoUnrenderedProviderNamespaceMemberShape(value: ProviderMemberDeclaration): boolean {
  return value.static !== true
    && value.readonly !== true
    && value.optional !== true
    && (value.kind === "method" ? value.type === undefined : (value.signatures?.length ?? 0) === 0);
}

function hasRequiredProviderMemberShape(value: ProviderMemberDeclaration): boolean {
  switch (value.kind) {
    case "method":
      return value.signatures !== undefined
        && value.signatures.length > 0
        && value.signatures.every((signature) => signature.returnType !== undefined);
    case "property":
    case "field":
      return value.type !== undefined;
    case "indexer":
      return value.signatures !== undefined
        && value.signatures.length > 0
        && value.signatures.every((signature) => signature.parameters.length === 1 && signature.returnType !== undefined);
    case "constructor":
      return value.signatures !== undefined && value.signatures.length > 0;
  }
}

export function isValidProviderSignatureDeclaration(value: ProviderSignatureDeclaration): boolean {
  return value.id.length > 0
    && (value.name === undefined || isIdentifierText(value.name))
    && (value.accessibility === undefined || value.accessibility === "public" ||
      value.accessibility === "protected" || value.accessibility === "protected-internal")
    && value.parameters.every(isValidProviderParameterDeclaration)
    && (value.returnType === undefined || isValidProviderTypeExpression(value.returnType))
    && (value.typeParameters ?? []).every(isValidProviderTypeParameterDeclaration);
}

function isValidProviderParameterDeclaration(value: ProviderParameterDeclaration): boolean {
  return isIdentifierText(value.name)
    && isValidProviderTypeExpression(value.type)
    && (value.passingMode === undefined || isArgumentPassingMode(value.passingMode))
    && (value.defaultType === undefined || isValidProviderTypeExpression(value.defaultType));
}

export function isValidProviderTypeParameterDeclaration(value: ProviderTypeParameterDeclaration): boolean {
  return isIdentifierText(value.name)
    && (value.constraints ?? []).every(isValidProviderTypeExpression)
    && (value.defaultType === undefined || isValidProviderTypeExpression(value.defaultType));
}

export function isValidProviderTypeExpression(value: ProviderTypeExpression): boolean {
  switch (value.kind) {
    case "any":
    case "unknown":
    case "void":
    case "never":
    case "undefined":
    case "boolean":
    case "string":
    case "number":
    case "bigint":
    case "object":
      return true;
    case "source-primitive":
      return isKnownSourcePrimitive(value.name);
    case "source-global":
      return isIdentifierText(value.name)
        && (value.typeArguments ?? []).every(isValidProviderTypeExpression);
    case "type-parameter":
      return isIdentifierText(value.name);
    case "array":
      return isValidProviderTypeExpression(value.elementType);
    case "tuple":
      return value.elementTypes.every(isValidProviderTypeExpression);
    case "union":
    case "intersection":
      return value.types.length > 0 && value.types.every(isValidProviderTypeExpression);
    case "function":
      return value.id.length > 0
        && value.parameters.every(isValidProviderParameterDeclaration)
        && isValidProviderTypeExpression(value.returnType)
        && (value.typeParameters ?? []).every(isValidProviderTypeParameterDeclaration);
    case "literal":
      return typeof value.value !== "number" || Number.isFinite(value.value);
    case "bigint-literal":
      return /^(?:0|-?[1-9][0-9]*)$/.test(value.value);
    case "provider-ref":
      return value.moduleSpecifier.length > 0
        && !isHostOwnedProviderVirtualFileName(value.moduleSpecifier)
        && (isIdentifierText(value.exportName) || value.exportName === "default")
        && (value.localName === undefined || isIdentifierText(value.localName))
        && (value.namespaceImport === undefined || isIdentifierText(value.namespaceImport))
        && !(value.localName !== undefined && value.namespaceImport !== undefined)
        && (value.exportName !== "default" || value.localName !== undefined || value.namespaceImport !== undefined)
        && (value.typeArguments ?? []).every(isValidProviderTypeExpression);
  }
}

function isValidProviderPropertyName(name: ProviderPropertyName): boolean {
  if (typeof name === "string") {
    return isIdentifierText(name);
  }
  switch (name.kind) {
    case "identifier":
      return isIdentifierText(name.text);
    case "string-literal":
      return name.text.length > 0;
    case "number-literal":
      return Number.isFinite(name.value);
    case "well-known-symbol":
      return isProviderWellKnownSymbolName(name.name);
  }
}

function isValidProviderNamespaceMemberName(name: ProviderPropertyName): boolean {
  if (typeof name === "string") {
    return isIdentifierText(name);
  }
  return name.kind === "identifier" && isIdentifierText(name.text);
}

function isKnownSourcePrimitive(name: SourcePrimitiveKind): boolean {
  switch (name) {
    case "bool":
    case "int8":
    case "uint8":
    case "int16":
    case "uint16":
    case "int32":
    case "uint32":
    case "int64":
    case "uint64":
    case "native-int":
    case "native-uint":
    case "int128":
    case "uint128":
    case "float16":
    case "float32":
    case "float64":
    case "decimal":
    case "char":
      return true;
    default:
      return false;
  }
}

const symbolNames: ReadonlySet<string> = new Set([
  "asyncDispose",
  "asyncIterator",
  "dispose",
  "hasInstance",
  "isConcatSpreadable",
  "iterator",
  "match",
  "matchAll",
  "replace",
  "search",
  "species",
  "split",
  "toPrimitive",
  "toStringTag",
  "unscopables",
] satisfies ProviderWellKnownSymbolName[]);

function isProviderWellKnownSymbolName(name: string) {
  return symbolNames.has(name);
}
