import {
  type ProviderTypeExpression, type ProviderParameterDeclaration, type ProviderTypeParameterDeclaration,
} from "./declarations.js";

interface ProviderCanonicalizationContext {
  readonly types: WeakMap<object, ProviderTypeExpression>;
}

function canonicalizeProviderExportOwnerParameter(
  context: ProviderCanonicalizationContext,
  parameter: ProviderParameterDeclaration,
): ProviderParameterDeclaration {
  return {
    name: parameter.name,
    type: canonicalizeProviderExportOwnerType(context, parameter.type),
    ...(parameter.passingMode === undefined || parameter.passingMode === "by-value"
      ? {}
      : { passingMode: parameter.passingMode }),
    ...(parameter.optional === true ? { optional: true } : {}),
    ...(parameter.rest === true ? { rest: true } : {}),
    ...(parameter.defaultType === undefined
      ? {}
      : { defaultType: canonicalizeProviderExportOwnerType(context, parameter.defaultType) }),
  };
}

function canonicalizeProviderAbiTypeParameter(
  parameter: ProviderTypeParameterDeclaration,
): ProviderTypeParameterDeclaration {
  return canonicalizeProviderAbiTypeParameterWithContext(
    { types: new WeakMap() },
    parameter,
  );
}

function canonicalizeProviderAbiTypeParameterWithContext(
  context: ProviderCanonicalizationContext,
  parameter: ProviderTypeParameterDeclaration,
): ProviderTypeParameterDeclaration {
  return {
    name: parameter.name,
    ...(parameter.constraints === undefined || parameter.constraints.length === 0
      ? {}
      : {
        constraints: parameter.constraints.map(
          (constraint) => canonicalizeProviderExportOwnerType(context, constraint),
        ),
      }),
    ...(parameter.defaultType === undefined
      ? {}
      : { defaultType: canonicalizeProviderExportOwnerType(context, parameter.defaultType) }),
    ...(parameter.variance === undefined ? {} : { variance: parameter.variance }),
  };
}

function canonicalizeProviderExportOwnerType(
  context: ProviderCanonicalizationContext,
  type: ProviderTypeExpression,
): ProviderTypeExpression {
  const cached = context.types.get(type);
  if (cached !== undefined) {
    return cached;
  }
  let canonical: ProviderTypeExpression;
  switch (type.kind) {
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
      canonical = { kind: type.kind };
      break;
    case "source-primitive":
      canonical = { kind: type.kind, name: type.name };
      break;
    case "source-global":
      canonical = {
        kind: type.kind,
        name: type.name,
        ...(type.typeArguments === undefined || type.typeArguments.length === 0
          ? {}
          : {
            typeArguments: type.typeArguments.map(
              (argument) => canonicalizeProviderExportOwnerType(context, argument),
            ),
          }),
      };
      break;
    case "type-parameter":
      canonical = { kind: type.kind, name: type.name };
      break;
    case "array":
      canonical = {
        kind: type.kind,
        elementType: canonicalizeProviderExportOwnerType(context, type.elementType),
      };
      break;
    case "tuple":
      canonical = {
        kind: type.kind,
        elementTypes: type.elementTypes.map(
          (elementType) => canonicalizeProviderExportOwnerType(context, elementType),
        ),
      };
      break;
    case "union":
    case "intersection":
      canonical = {
        kind: type.kind,
        types: type.types.map(
          (compositeType) => canonicalizeProviderExportOwnerType(context, compositeType),
        ),
      };
      break;
    case "function":
      canonical = {
        kind: type.kind,
        id: type.id,
        parameters: type.parameters.map(
          (parameter) => canonicalizeProviderExportOwnerParameter(context, parameter),
        ),
        returnType: canonicalizeProviderExportOwnerType(context, type.returnType),
        ...(type.typeParameters === undefined || type.typeParameters.length === 0
          ? {}
          : {
            typeParameters: type.typeParameters.map(
              (parameter) => canonicalizeProviderAbiTypeParameterWithContext(context, parameter),
            ),
          }),
      };
      break;
    case "literal":
      canonical = {
        kind: type.kind,
        value: typeof type.value === "number" && Object.is(type.value, -0) ? 0 : type.value,
      };
      break;
    case "bigint-literal":
      canonical = { kind: type.kind, value: type.value };
      break;
    case "provider-ref":
      canonical = {
        kind: type.kind,
        moduleSpecifier: type.moduleSpecifier,
        exportName: type.exportName,
        ...(type.typeArguments === undefined || type.typeArguments.length === 0
          ? {}
          : {
            typeArguments: type.typeArguments.map(
              (argument) => canonicalizeProviderExportOwnerType(context, argument),
            ),
          }),
      };
      break;
  }
  context.types.set(type, canonical);
  return canonical;
}

export function getProviderTypeParameterContractKey(parameter: ProviderTypeParameterDeclaration) {
  return JSON.stringify(canonicalizeProviderAbiTypeParameter(parameter));
}
