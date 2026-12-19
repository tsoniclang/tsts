import {
  type ProviderDeclarationModel, type ProviderExportDeclaration, type ProviderImportDeclaration,
  type ProviderRequestedExport, type ProviderHeritageDeclaration,
} from "./declarations.js";
import {
  hasValidProviderExportTypeParameterScope, hasValidProviderReferenceBindingsForExport, hasValidProviderValueHeritageReferences,
  type ProviderDeclarationValidationContext,
} from "./model-references.js";
import {
  hasUniqueProviderCallableIdentities,
} from "./model-identity.js";
import {
  getProviderExportName, getProviderSourceExportName, getProviderTypeFamilyVariantExportMap,
  collectProviderTypeFamilyRenderGroups, isHostOwnedProviderVirtualFileName, isIdentifierText,
  providerTypeFamilyDefaultValueName, providerTypeFamilyDefaultTypeName, providerTypeFamilyIsAnyTypeName,
  providerTypeFamilyIsDefaultTypeName, encodeIdentityTuple, getProviderTypeFamilyVariantNominalMemberName,
  getProviderPropertyNameText, getProviderTypeFamilyVariantLocalName,
} from "./model-names.js";
import {
  isValidProviderTypeExpression, isValidProviderTypeParameterDeclaration, isValidProviderSignatureDeclaration,
  isValidProviderEnumMemberDeclaration, isValidProviderNamespaceMemberDeclaration, isValidProviderMemberDeclaration,
} from "./model-shape.js";
import {
  getProviderTypeParameterContractKey,
} from "./model-parameters.js";

interface ProviderDeclarationModelValidationFailure {
  readonly reason:
    | "module-specifier-mismatch"
    | "provider-module-identity-mismatch"
    | "invalid-import-declaration"
    | "invalid-export-declaration"
    | "invalid-export-type-parameter-scope"
    | "invalid-provider-reference-binding"
    | "invalid-value-heritage-reference"
    | "invalid-type-family-contract"
    | "duplicate-callable-identity";
  readonly path: string;
}

export function validateProviderDeclarationModel(
  value: ProviderDeclarationModel,
  resolution: Pick<ProviderDeclarationModel, "moduleSpecifier" | "providerModuleId">,
): ProviderDeclarationModelValidationFailure | undefined {
  const context = createProviderDeclarationValidationContext(value);
  if (value.moduleSpecifier !== resolution.moduleSpecifier) {
    return { reason: "module-specifier-mismatch", path: "moduleSpecifier" };
  }
  if (value.providerModuleId !== resolution.providerModuleId) {
    return {
      reason: "provider-module-identity-mismatch",
      path: "providerModuleId",
    };
  }
  const invalidImportIndex = (value.imports ?? []).findIndex(
    (declaration) => !isValidProviderImportDeclaration(declaration),
  );
  if (invalidImportIndex >= 0) {
    return {
      reason: "invalid-import-declaration",
      path: `imports[${invalidImportIndex}]`,
    };
  }
  const invalidExportIndex = value.exports.findIndex(
    (declaration) => !isValidProviderExportDeclaration(declaration),
  );
  if (invalidExportIndex >= 0) {
    return {
      reason: "invalid-export-declaration",
      path: `exports[${invalidExportIndex}]`,
    };
  }
  const invalidScopeIndex = value.exports.findIndex(
    (declaration) => !hasValidProviderExportTypeParameterScope(declaration),
  );
  if (invalidScopeIndex >= 0) {
    return {
      reason: "invalid-export-type-parameter-scope",
      path: `exports[${invalidScopeIndex}]`,
    };
  }
  const invalidReferenceIndex = value.exports.findIndex(
    (declaration) => !hasValidProviderReferenceBindingsForExport(declaration, context),
  );
  if (invalidReferenceIndex >= 0) {
    return {
      reason: "invalid-provider-reference-binding",
      path: `exports[${invalidReferenceIndex}]`,
    };
  }
  const invalidHeritageIndex = value.exports.findIndex(
    (declaration) => !hasValidProviderValueHeritageReferences(declaration, context),
  );
  if (invalidHeritageIndex >= 0) {
    return {
      reason: "invalid-value-heritage-reference",
      path: `exports[${invalidHeritageIndex}]`,
    };
  }
  if (!isValidProviderTypeFamilyDeclarations(
    value.moduleSpecifier,
    value.exports,
    value.imports ?? [],
  )) {
    return { reason: "invalid-type-family-contract", path: "exports" };
  }
  if (!hasUniqueProviderCallableIdentities(value)) {
    return { reason: "duplicate-callable-identity", path: "exports" };
  }
  return undefined;
}

function createProviderDeclarationValidationContext(model: ProviderDeclarationModel): ProviderDeclarationValidationContext {
  const sameModuleProviderRefNames = new Set<string>();
  const exportsByName = new Map<string, ProviderExportDeclaration>();
  const ambiguousNames = new Set<string>();
  const recordExportName = (name: string, declaration: ProviderExportDeclaration): void => {
    if (ambiguousNames.has(name)) {
      return;
    }
    const existing = exportsByName.get(name);
    if (existing === undefined || existing === declaration) {
      exportsByName.set(name, declaration);
      sameModuleProviderRefNames.add(name);
      return;
    }
    const sameFamily = existing.sourceTypeFamily !== undefined
      && declaration.sourceTypeFamily !== undefined
      && existing.sourceTypeFamily.exportName === declaration.sourceTypeFamily.exportName;
    if (sameFamily) {
      return;
    }
    exportsByName.delete(name);
    sameModuleProviderRefNames.delete(name);
    ambiguousNames.add(name);
  };
  for (const declaration of model.exports) {
    const exportName = getProviderExportName(declaration);
    const sourceExportName = getProviderSourceExportName(declaration);
    recordExportName(exportName, declaration);
    recordExportName(sourceExportName, declaration);
  }
  return {
    moduleSpecifier: model.moduleSpecifier,
    sameModuleProviderRefNames,
    exportsByName,
    typeFamilyVariantByProviderRefKey: getProviderTypeFamilyVariantExportMap(
      model.moduleSpecifier,
      collectProviderTypeFamilyRenderGroups(model.exports),
    ),
    importBindings: model.imports ?? [],
  };
}

function isValidProviderImportDeclaration(value: ProviderImportDeclaration): boolean {
  const hasNamespace = value.namespaceImport !== undefined;
  const hasDefault = value.defaultImport !== undefined;
  const namedImports = value.namedImports ?? [];
  return value.moduleSpecifier.length > 0
    && !isHostOwnedProviderVirtualFileName(value.moduleSpecifier)
    && (value.defaultImport === undefined || isIdentifierText(value.defaultImport))
    && (value.namespaceImport === undefined || isIdentifierText(value.namespaceImport))
    && namedImports.every(isValidProviderRequestedExport)
    && (hasDefault || hasNamespace || namedImports.length > 0)
    && !(hasNamespace && namedImports.length > 0);
}

function isValidProviderRequestedExport(value: ProviderRequestedExport): boolean {
  return isIdentifierText(value.exportedName)
    && (value.localName === undefined || isIdentifierText(value.localName))
    && (value.kind === undefined || value.kind === "type" || value.kind === "value" || value.kind === "unknown");
}

function isValidProviderExportDeclaration(value: ProviderExportDeclaration): boolean {
  return value.id.length > 0
    && isIdentifierText(value.name)
    && isValidProviderExportName(value)
    && isValidProviderTypeFamilyDeclaration(value)
    && hasRequiredProviderExportShape(value)
    && hasNoUnrenderedProviderExportShape(value)
    && hasValidProviderHeritageShape(value)
    && (value.type === undefined || isValidProviderTypeExpression(value.type))
    && (value.typeParameters ?? []).every(isValidProviderTypeParameterDeclaration)
    && (value.heritage ?? []).every(isValidProviderHeritageDeclaration)
    && (value.signatures ?? []).every(signature =>
      signature.accessibility === undefined && isValidProviderSignatureDeclaration(signature))
    && (value.kind === "enum"
      ? (value.members ?? []).every(isValidProviderEnumMemberDeclaration)
      : value.kind === "namespace" || value.kind === "function"
        ? (value.members ?? []).every(isValidProviderNamespaceMemberDeclaration)
        : (value.members ?? []).every(isValidProviderMemberDeclaration));
}

function hasNoUnrenderedProviderExportShape(value: ProviderExportDeclaration): boolean {
  const noType = value.type === undefined;
  const noTypeParameters = (value.typeParameters?.length ?? 0) === 0;
  const noHeritage = (value.heritage?.length ?? 0) === 0;
  const noMembers = (value.members?.length ?? 0) === 0;
  const noSignatures = (value.signatures?.length ?? 0) === 0;
  switch (value.kind) {
    case "class":
    case "interface":
      return noType && noSignatures;
    case "function":
      return noType && noTypeParameters && noHeritage;
    case "type":
      return noHeritage && noMembers && noSignatures;
    case "value":
      return noTypeParameters && noHeritage && noMembers && noSignatures;
    case "namespace":
    case "enum":
      return noType && noTypeParameters && noHeritage && noSignatures;
  }
}

function hasValidProviderHeritageShape(value: ProviderExportDeclaration): boolean {
  const heritage = value.heritage ?? [];
  if (value.kind === "class") {
    return heritage.filter((clause) => clause.kind === "extends").length <= 1;
  }
  if (value.kind === "interface") {
    return heritage.every((clause) => clause.kind === "extends");
  }
  return heritage.length === 0;
}

function isValidProviderTypeFamilyDeclaration(value: ProviderExportDeclaration): boolean {
  if (value.sourceTypeFamily === undefined) {
    return true;
  }
  return value.exportKind !== "default"
    && isIdentifierText(value.sourceTypeFamily.exportName)
    && Number.isSafeInteger(value.sourceTypeFamily.typeArgumentCount)
    && value.sourceTypeFamily.typeArgumentCount >= 0
    && value.sourceTypeFamily.typeArgumentCount === (value.typeParameters ?? []).length
    && (value.typeParameters ?? []).every((parameter) => parameter.defaultType === undefined)
    && (value.kind === "class" || value.kind === "interface" || value.kind === "type");
}

function isValidProviderTypeFamilyDeclarations(
  moduleSpecifier: string,
  exports: readonly ProviderExportDeclaration[],
  imports: readonly ProviderImportDeclaration[],
): boolean {
  const reservedLocalNames = new Set([
    providerTypeFamilyDefaultValueName,
    providerTypeFamilyDefaultTypeName,
    providerTypeFamilyIsAnyTypeName,
    providerTypeFamilyIsDefaultTypeName,
  ]);
  const importLocalNames = new Set<string>();
  const collectImportLocalName = (name: string | undefined) => {
    if (name !== undefined) {
      importLocalNames.add(name);
    }
  };
  for (const importDeclaration of imports) {
    collectImportLocalName(importDeclaration.defaultImport);
    collectImportLocalName(importDeclaration.namespaceImport);
    for (const namedImport of importDeclaration.namedImports ?? []) {
      importLocalNames.add(namedImport.localName ?? namedImport.exportedName);
    }
  }
  const publicExports = new Set<string>();
  const familyGroups = new Map<string, ProviderExportDeclaration[]>();
  const familyLocalReferenceOwners = new Map<string, string>();
  const localNames = new Set(exports.filter((declaration) => declaration.sourceTypeFamily === undefined).map((declaration) => declaration.name));
  for (const declaration of exports) {
    if (declaration.sourceTypeFamily === undefined) {
      const exportName = getProviderExportName(declaration);
      if (publicExports.has(exportName)) {
        return false;
      }
      publicExports.add(exportName);
      continue;
    }
    const familyName = declaration.sourceTypeFamily.exportName;
    if (reservedLocalNames.has(familyName)) {
      return false;
    }
    const group = familyGroups.get(familyName) ?? [];
    const localReferenceKey = encodeIdentityTuple([
      getProviderExportName(declaration),
      declaration.sourceTypeFamily.typeArgumentCount,
    ]);
    const existingLocalReferenceOwner = familyLocalReferenceOwners.get(localReferenceKey);
    if (existingLocalReferenceOwner !== undefined && existingLocalReferenceOwner !== familyName) {
      return false;
    }
    familyLocalReferenceOwners.set(localReferenceKey, familyName);
    group.push(declaration);
    familyGroups.set(familyName, group);
  }
  if (familyGroups.size > 0 && [...reservedLocalNames].some((name) => localNames.has(name) || importLocalNames.has(name) || publicExports.has(name))) {
    return false;
  }
  for (const [familyName, variants] of familyGroups) {
    if (publicExports.has(familyName) || importLocalNames.has(familyName) || localNames.has(familyName)) {
      return false;
    }
    publicExports.add(familyName);
    if (variants.some((variant) => variant.kind === "class") && !variants.every((variant) => variant.kind === "class")) {
      return false;
    }
    if (variants.some((variant) => {
      if (variant.kind !== "class") {
        return false;
      }
      const nominalMemberName = getProviderTypeFamilyVariantNominalMemberName(
        moduleSpecifier,
        variant,
      );
      return (variant.members ?? []).some((member) =>
        getProviderPropertyNameText(member.name) === nominalMemberName
      );
    })) {
      return false;
    }
    const arities = variants.map((variant) => variant.sourceTypeFamily!.typeArgumentCount).sort((left, right) => left - right);
    const generatedLocalNames = variants.map(getProviderTypeFamilyVariantLocalName);
    if (generatedLocalNames.some((name) => localNames.has(name) || importLocalNames.has(name) || reservedLocalNames.has(name))) {
      return false;
    }
    for (const name of generatedLocalNames) {
      localNames.add(name);
    }
    for (let index = 1; index < arities.length; index++) {
      if (arities[index] === arities[index - 1]) {
        return false;
      }
    }
    const minArity = arities[0]!;
    const maxArity = arities[arities.length - 1]!;
    for (let arity = minArity; arity <= maxArity; arity++) {
      if (!arities.includes(arity)) {
        return false;
      }
    }
    const orderedVariants = [...variants].sort((left, right) =>
      left.sourceTypeFamily!.typeArgumentCount - right.sourceTypeFamily!.typeArgumentCount);
    const maxTypeParameters = orderedVariants[orderedVariants.length - 1]!.typeParameters ?? [];
    for (const variant of orderedVariants) {
      const typeParameters = variant.typeParameters ?? [];
      for (let index = 0; index < typeParameters.length; index++) {
        if (getProviderTypeParameterContractKey(typeParameters[index]!) !== getProviderTypeParameterContractKey(maxTypeParameters[index]!)) {
          return false;
        }
      }
    }
    for (let index = minArity; index < maxArity; index++) {
      if ((maxTypeParameters[index]?.constraints?.length ?? 0) > 0) {
        return false;
      }
    }
  }
  return true;
}

function isValidProviderExportName(value: ProviderExportDeclaration): boolean {
  const exportName = getProviderExportName(value);
  if (value.exportKind !== undefined && value.exportKind !== "named" && value.exportKind !== "default") {
    return false;
  }
  if (value.exportKind === "default" && value.exportName !== undefined && value.exportName !== "default") {
    return false;
  }
  if (exportName !== "default" && !isIdentifierText(exportName)) {
    return false;
  }
  return true;
}

function isValidProviderHeritageDeclaration(value: ProviderHeritageDeclaration): boolean {
  return (value.kind === "extends" || value.kind === "implements")
    && isValidProviderTypeExpression(value.type);
}

function hasRequiredProviderExportShape(value: ProviderExportDeclaration): boolean {
  switch (value.kind) {
    case "function":
      return value.signatures !== undefined
        && value.signatures.length > 0
        && value.signatures.every((signature) => signature.returnType !== undefined);
    case "type":
    case "value":
      return value.type !== undefined;
    case "class":
    case "interface":
    case "namespace":
    case "enum":
      return true;
  }
}
