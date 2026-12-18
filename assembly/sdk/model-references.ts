import {
  type ProviderExportDeclaration, type ProviderImportDeclaration, type ProviderMemberDeclaration,
  type ProviderSignatureDeclaration, type ProviderParameterDeclaration, type ProviderTypeParameterDeclaration,
  type ProviderTypeExpression,
} from "./declarations.js";
import {
  getProviderRefKey,
} from "./model-names.js";

export interface ProviderDeclarationValidationContext {
  readonly moduleSpecifier: string;
  readonly sameModuleProviderRefNames: ReadonlySet<string>;
  readonly exportsByName: ReadonlyMap<string, ProviderExportDeclaration>;
  readonly typeFamilyVariantByProviderRefKey: ReadonlyMap<string, ProviderExportDeclaration>;
  readonly importBindings: readonly ProviderImportDeclaration[];
}

export function hasValidProviderExportTypeParameterScope(value: ProviderExportDeclaration): boolean {
  const exportTypeParameters = value.typeParameters ?? [];
  if (!hasValidProviderTypeParameterDeclarations(exportTypeParameters, new Set())) {
    return false;
  }
  const exportTypeParameterScope = getProviderTypeParameterScope(new Set(), exportTypeParameters);
  if (value.type !== undefined && !hasValidProviderTypeExpressionScope(value.type, exportTypeParameterScope)) {
    return false;
  }
  if ((value.heritage ?? []).some((heritage) => !hasValidProviderTypeExpressionScope(heritage.type, exportTypeParameterScope))) {
    return false;
  }
  if ((value.signatures ?? []).some((signature) => !hasValidProviderSignatureTypeParameterScope(signature, new Set()))) {
    return false;
  }
  if (value.kind === "namespace") {
    return (value.members ?? []).every((member) => hasValidProviderNamespaceMemberTypeParameterScope(member));
  }
  if (value.kind === "enum") {
    return true;
  }
  return (value.members ?? []).every((member) => hasValidProviderMemberTypeParameterScope(member, exportTypeParameterScope));
}

function hasValidProviderMemberTypeParameterScope(member: ProviderMemberDeclaration, parentScope: ReadonlySet<string>): boolean {
  const memberParentScope = member.static === true ? new Set<string>() : parentScope;
  if (member.type !== undefined && !hasValidProviderTypeExpressionScope(member.type, memberParentScope)) {
    return false;
  }
  return (member.signatures ?? []).every((signature) => hasValidProviderSignatureTypeParameterScope(signature, memberParentScope));
}

function hasValidProviderNamespaceMemberTypeParameterScope(member: ProviderMemberDeclaration): boolean {
  if (member.type !== undefined && !hasValidProviderTypeExpressionScope(member.type, new Set())) {
    return false;
  }
  return (member.signatures ?? []).every((signature) => hasValidProviderSignatureTypeParameterScope(signature, new Set()));
}

function hasValidProviderSignatureTypeParameterScope(signature: ProviderSignatureDeclaration, parentScope: ReadonlySet<string>): boolean {
  const typeParameters = signature.typeParameters ?? [];
  if (!hasValidProviderTypeParameterDeclarations(typeParameters, parentScope)) {
    return false;
  }
  const scope = getProviderTypeParameterScope(parentScope, typeParameters);
  return signature.parameters.every((parameter) => hasValidProviderParameterTypeParameterScope(parameter, scope))
    && (signature.returnType === undefined || hasValidProviderTypeExpressionScope(signature.returnType, scope));
}

function hasValidProviderParameterTypeParameterScope(parameter: ProviderParameterDeclaration, scope: ReadonlySet<string>): boolean {
  return hasValidProviderTypeExpressionScope(parameter.type, scope)
    && (parameter.defaultType === undefined || hasValidProviderTypeExpressionScope(parameter.defaultType, scope));
}

function hasValidProviderTypeParameterDeclarations(typeParameters: readonly ProviderTypeParameterDeclaration[], parentScope: ReadonlySet<string>): boolean {
  const names = new Set<string>();
  let hasDefault = false;
  for (const parameter of typeParameters) {
    if (names.has(parameter.name) || parentScope.has(parameter.name)) {
      return false;
    }
    if (hasDefault && parameter.defaultType === undefined) {
      return false;
    }
    if (parameter.defaultType !== undefined) {
      hasDefault = true;
    }
    names.add(parameter.name);
  }
  const constraintScope = new Set(parentScope);
  for (const name of names) {
    constraintScope.add(name);
  }
  const defaultScope = new Set(parentScope);
  for (const parameter of typeParameters) {
    if ((parameter.constraints ?? []).some((constraint) => !hasValidProviderTypeExpressionScope(constraint, constraintScope))) {
      return false;
    }
    if (parameter.defaultType !== undefined && !hasValidProviderTypeExpressionScope(parameter.defaultType, defaultScope)) {
      return false;
    }
    defaultScope.add(parameter.name);
  }
  return true;
}

export function hasValidProviderReferenceBindingsForExport(declaration: ProviderExportDeclaration, context: ProviderDeclarationValidationContext): boolean {
  if (declaration.type !== undefined && !hasValidProviderReferenceBindings(declaration.type, context)) {
    return false;
  }
  if ((declaration.typeParameters ?? []).some((parameter) => !hasValidProviderTypeParameterReferenceBindings(parameter, context))) {
    return false;
  }
  if ((declaration.heritage ?? []).some((heritage) => !hasValidProviderReferenceBindings(heritage.type, context))) {
    return false;
  }
  if ((declaration.signatures ?? []).some((signature) => !hasValidProviderSignatureReferenceBindings(signature, context))) {
    return false;
  }
  return (declaration.members ?? []).every((member) => hasValidProviderMemberReferenceBindings(member, context));
}

function hasValidProviderTypeParameterReferenceBindings(parameter: ProviderTypeParameterDeclaration, context: ProviderDeclarationValidationContext): boolean {
  return (parameter.constraints ?? []).every((constraint) => hasValidProviderReferenceBindings(constraint, context))
    && (parameter.defaultType === undefined || hasValidProviderReferenceBindings(parameter.defaultType, context));
}

function hasValidProviderSignatureReferenceBindings(signature: ProviderSignatureDeclaration, context: ProviderDeclarationValidationContext): boolean {
  return (signature.typeParameters ?? []).every((parameter) => hasValidProviderTypeParameterReferenceBindings(parameter, context))
    && signature.parameters.every((parameter) => hasValidProviderParameterReferenceBindings(parameter, context))
    && (signature.returnType === undefined || hasValidProviderReferenceBindings(signature.returnType, context));
}

function hasValidProviderParameterReferenceBindings(parameter: ProviderParameterDeclaration, context: ProviderDeclarationValidationContext): boolean {
  return hasValidProviderReferenceBindings(parameter.type, context)
    && (parameter.defaultType === undefined || hasValidProviderReferenceBindings(parameter.defaultType, context));
}

function hasValidProviderMemberReferenceBindings(member: ProviderMemberDeclaration, context: ProviderDeclarationValidationContext): boolean {
  return (member.type === undefined || hasValidProviderReferenceBindings(member.type, context))
    && (member.signatures ?? []).every((signature) => hasValidProviderSignatureReferenceBindings(signature, context));
}

function hasValidProviderReferenceBindings(type: ProviderTypeExpression, context: ProviderDeclarationValidationContext): boolean {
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
    case "source-primitive":
    case "type-parameter":
    case "literal":
    case "bigint-literal":
      return true;
    case "source-global":
      return (type.typeArguments ?? []).every((typeArgument) => hasValidProviderReferenceBindings(typeArgument, context));
    case "array":
      return hasValidProviderReferenceBindings(type.elementType, context);
    case "tuple":
      return type.elementTypes.every((elementType) => hasValidProviderReferenceBindings(elementType, context));
    case "union":
    case "intersection":
      return type.types.every((memberType) => hasValidProviderReferenceBindings(memberType, context));
    case "function":
      return (type.typeParameters ?? []).every((parameter) => hasValidProviderTypeParameterReferenceBindings(parameter, context))
        && type.parameters.every((parameter) => hasValidProviderParameterReferenceBindings(parameter, context))
        && hasValidProviderReferenceBindings(type.returnType, context);
    case "provider-ref":
      return hasValidProviderRefBinding(type, context)
        && (type.typeArguments ?? []).every((typeArgument) => hasValidProviderReferenceBindings(typeArgument, context));
  }
}

function hasValidProviderRefBinding(type: Extract<ProviderTypeExpression, { readonly kind: "provider-ref" }>, context: ProviderDeclarationValidationContext): boolean {
  if (type.moduleSpecifier === context.moduleSpecifier) {
    const declaration = context.exportsByName.get(type.exportName);
    if (declaration === undefined || !context.sameModuleProviderRefNames.has(type.exportName)) {
      return false;
    }
    if (declaration.sourceTypeFamily === undefined) {
      return isProviderDeclarationTypeCapable(declaration);
    }
    const variant = context.typeFamilyVariantByProviderRefKey.get(getProviderRefKey(
      type.moduleSpecifier,
      type.exportName,
      type.typeArguments?.length ?? 0,
    ));
    return variant !== undefined && isProviderDeclarationTypeCapable(variant);
  }
  if (type.namespaceImport !== undefined) {
    return context.importBindings.some((importDeclaration) =>
      importDeclaration.moduleSpecifier === type.moduleSpecifier
      && importDeclaration.namespaceImport === type.namespaceImport);
  }
  if (type.exportName === "default") {
    return type.localName !== undefined
      && context.importBindings.some((importDeclaration) =>
        importDeclaration.moduleSpecifier === type.moduleSpecifier
        && importDeclaration.defaultImport === type.localName);
  }
  const renderedLocalName = type.localName ?? type.exportName;
  return context.importBindings.some((importDeclaration) =>
    importDeclaration.moduleSpecifier === type.moduleSpecifier
    && (importDeclaration.namedImports ?? []).some((namedImport) =>
      namedImport.exportedName === type.exportName
      && (namedImport.localName ?? namedImport.exportedName) === renderedLocalName));
}

export function hasValidProviderValueHeritageReferences(declaration: ProviderExportDeclaration, context: ProviderDeclarationValidationContext): boolean {
  if (declaration.kind !== "class") {
    return true;
  }
  return (declaration.heritage ?? []).every((heritage) =>
    heritage.kind !== "extends" || hasValidProviderValueHeritageReference(heritage.type, context));
}

function hasValidProviderValueHeritageReference(type: ProviderTypeExpression, context: ProviderDeclarationValidationContext): boolean {
  if (type.kind === "source-global") {
    return true;
  }
  if (type.kind !== "provider-ref") {
    return false;
  }
  if (type.moduleSpecifier !== context.moduleSpecifier) {
    return hasValueCapableProviderImportBinding(type, context.importBindings);
  }
  const declaration = context.exportsByName.get(type.exportName);
  if (declaration === undefined) {
    return false;
  }
  if (declaration.sourceTypeFamily === undefined) {
    if (declaration.kind !== "class") {
      return false;
    }
    const typeArgumentCount = type.typeArguments?.length ?? 0;
    const arity = getProviderClassArity(declaration);
    return typeArgumentCount >= arity.required && typeArgumentCount <= arity.maximum;
  }
  const sourceTypeArgumentCount = type.typeArguments?.length ?? 0;
  const selectedVariant = [...context.exportsByName.values()].find((candidate) =>
    candidate.sourceTypeFamily?.exportName === declaration.sourceTypeFamily?.exportName
    && candidate.sourceTypeFamily?.typeArgumentCount === sourceTypeArgumentCount);
  return selectedVariant?.kind === "class";
}

function hasValueCapableProviderImportBinding(
  type: Extract<ProviderTypeExpression, { readonly kind: "provider-ref" }>,
  imports: readonly ProviderImportDeclaration[],
): boolean {
  return imports.some((importDeclaration) => {
    if (importDeclaration.moduleSpecifier !== type.moduleSpecifier || importDeclaration.typeOnly === true) {
      return false;
    }
    if (type.namespaceImport !== undefined) {
      return importDeclaration.namespaceImport === type.namespaceImport;
    }
    if (type.exportName === "default") {
      return type.localName !== undefined && importDeclaration.defaultImport === type.localName;
    }
    const localName = type.localName ?? type.exportName;
    return (importDeclaration.namedImports ?? []).some((namedImport) =>
      namedImport.exportedName === type.exportName
      && (namedImport.localName ?? namedImport.exportedName) === localName
      && namedImport.kind !== "type");
  });
}

function getProviderTypeParameterScope(parentScope: ReadonlySet<string>, typeParameters: readonly ProviderTypeParameterDeclaration[]): ReadonlySet<string> {
  const scope = new Set(parentScope);
  for (const parameter of typeParameters) {
    scope.add(parameter.name);
  }
  return scope;
}

function hasValidProviderTypeExpressionScope(type: ProviderTypeExpression, scope: ReadonlySet<string>): boolean {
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
    case "source-primitive":
    case "literal":
    case "bigint-literal":
      return true;
    case "source-global":
      return (type.typeArguments ?? []).every((typeArgument) => hasValidProviderTypeExpressionScope(typeArgument, scope));
    case "type-parameter":
      return scope.has(type.name);
    case "array":
      return hasValidProviderTypeExpressionScope(type.elementType, scope);
    case "tuple":
      return type.elementTypes.every((elementType) => hasValidProviderTypeExpressionScope(elementType, scope));
    case "union":
    case "intersection":
      return type.types.every((memberType) => hasValidProviderTypeExpressionScope(memberType, scope));
    case "function": {
      const typeParameters = type.typeParameters ?? [];
      if (!hasValidProviderTypeParameterDeclarations(typeParameters, scope)) {
        return false;
      }
      const functionScope = getProviderTypeParameterScope(scope, typeParameters);
      return type.parameters.every((parameter) => hasValidProviderParameterTypeParameterScope(parameter, functionScope))
        && hasValidProviderTypeExpressionScope(type.returnType, functionScope);
    }
    case "provider-ref":
      return (type.typeArguments ?? []).every((typeArgument) => hasValidProviderTypeExpressionScope(typeArgument, scope));
  }
}

function isProviderDeclarationTypeCapable(declaration: ProviderExportDeclaration): boolean {
  return declaration.kind === "class"
    || declaration.kind === "interface"
    || declaration.kind === "type"
    || declaration.kind === "enum";
}

function getProviderClassArity(declaration: ProviderExportDeclaration): { readonly required: number; readonly maximum: number } {
  const typeParameters = declaration.typeParameters ?? [];
  const firstDefault = typeParameters.findIndex((parameter) => parameter.defaultType !== undefined);
  return {
    required: firstDefault < 0 ? typeParameters.length : firstDefault,
    maximum: typeParameters.length,
  };
}
