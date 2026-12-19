import {
  type ProviderExportDeclaration, type ProviderPropertyName,
} from "./declarations.js";

export function isIdentifierText(text: string): boolean {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(text);
}

export const providerTypeFamilyDefaultValueName = "__tstsProviderTypeFamilyDefault";
export const providerTypeFamilyDefaultTypeName = "__TstsProviderTypeFamilyDefault";
export const providerTypeFamilyIsAnyTypeName = "__TstsProviderTypeFamilyIsAny";
export const providerTypeFamilyIsDefaultTypeName = "__TstsProviderTypeFamilyIsDefault";

export function getProviderExportName(declaration: ProviderExportDeclaration): string {
  return declaration.exportKind === "default" ? "default" : declaration.exportName ?? declaration.name;
}

export function getProviderSourceExportName(declaration: ProviderExportDeclaration): string {
  return declaration.sourceTypeFamily?.exportName ?? getProviderExportName(declaration);
}

export function getProviderPropertyNameText(name: ProviderPropertyName): string {
  if (typeof name === "string") {
    return name;
  }
  switch (name.kind) {
    case "identifier":
    case "string-literal":
      return name.text;
    case "number-literal":
      return String(name.value);
    case "well-known-symbol":
      return `Symbol.${name.name}`;
  }
}

export function collectProviderTypeFamilyRenderGroups(exports: readonly ProviderExportDeclaration[]): ReadonlyMap<string, ProviderTypeFamilyRenderGroup> {
  const groups = new Map<string, ProviderExportDeclaration[]>();
  for (const declaration of exports) {
    const family = declaration.sourceTypeFamily;
    if (family === undefined) {
      continue;
    }
    const variants = groups.get(family.exportName) ?? [];
    variants.push(declaration);
    groups.set(family.exportName, variants);
  }
  return new Map([...groups].map(([exportName, variants]) => [
    exportName,
    {
      exportName,
      variants: variants.sort((left, right) => left.sourceTypeFamily!.typeArgumentCount - right.sourceTypeFamily!.typeArgumentCount),
    },
  ]));
}

export function getProviderTypeFamilyVariantExportMap(moduleSpecifier: string, groups: ReadonlyMap<string, ProviderTypeFamilyRenderGroup>): ReadonlyMap<string, ProviderExportDeclaration> {
  const variants = new Map<string, ProviderExportDeclaration>();
  const ambiguousKeys = new Set<string>();
  const recordVariant = (key: string, variant: ProviderExportDeclaration): void => {
    if (ambiguousKeys.has(key)) {
      return;
    }
    const existing = variants.get(key);
    if (existing === undefined || existing === variant) {
      variants.set(key, variant);
      return;
    }
    variants.delete(key);
    ambiguousKeys.add(key);
  };
  for (const group of groups.values()) {
    for (const variant of group.variants) {
      const typeArgumentCount = variant.sourceTypeFamily!.typeArgumentCount;
      recordVariant(getProviderRefKey(moduleSpecifier, getProviderExportName(variant), typeArgumentCount), variant);
      recordVariant(getProviderRefKey(moduleSpecifier, group.exportName, typeArgumentCount), variant);
    }
  }
  return variants;
}

export function getProviderRefKey(moduleSpecifier: string, exportName: string, typeArgumentCount: number): string {
  return encodeIdentityTuple([moduleSpecifier, exportName, typeArgumentCount]);
}

export function getProviderTypeFamilyVariantLocalName(declaration: ProviderExportDeclaration): string {
  return `__TstsProvider_${declaration.sourceTypeFamily!.exportName}_${declaration.sourceTypeFamily!.typeArgumentCount}`;
}

export interface ProviderTypeFamilyRenderGroup {
  readonly exportName: string;
  readonly variants: readonly ProviderExportDeclaration[];
}

interface ProviderTypeFamilyVariantIdentity {
  readonly id: string;
  readonly sourceTypeFamily?: {
    readonly exportName: string;
    readonly typeArgumentCount: number;
  };
}

function getStableProviderVirtualSliceSuffix(value: string): string {
  const hashes = [0x811c9dc5, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35];
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    for (let hashIndex = 0; hashIndex < hashes.length; hashIndex++) {
      hashes[hashIndex] = Math.imul((hashes[hashIndex]! ^ code ^ hashIndex), 0x01000193);
    }
  }
  return hashes.map((hash) => (hash >>> 0).toString(36).padStart(7, "0")).join("");
}

export function getProviderTypeFamilyVariantNominalMemberName(
  moduleSpecifier: string,
  declaration: ProviderTypeFamilyVariantIdentity,
): string {
  const family = declaration.sourceTypeFamily;
  if (family === undefined) {
    throw new Error("A provider type-family nominal member requires a concrete family variant.");
  }
  return `__tstsProviderTypeFamilyVariant_${getStableProviderVirtualSliceSuffix(
    encodeIdentityTuple([
      moduleSpecifier,
      family.exportName,
      String(family.typeArgumentCount),
      declaration.id,
    ]),
  )}`;
}

export function encodeIdentityTuple(
  parts: readonly (string | number | boolean | null | undefined)[],
): string {
  return JSON.stringify(parts.map((part) => {
    if (part === undefined) {
      return ["undefined"];
    }
    if (typeof part !== "number") {
      return [typeof part, part];
    }
    if (Number.isNaN(part)) {
      return ["number", "NaN"];
    }
    if (part === Number.POSITIVE_INFINITY) {
      return ["number", "+Infinity"];
    }
    if (part === Number.NEGATIVE_INFINITY) {
      return ["number", "-Infinity"];
    }
    if (Object.is(part, -0)) {
      return ["number", "-0"];
    }
    return ["number", part];
  }));
}

export function isHostOwnedProviderVirtualFileName(fileName: string): boolean {
  return fileName.startsWith("tsts-provider://");
}
