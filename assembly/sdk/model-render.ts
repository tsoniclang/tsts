import {
  type ProviderDeclarationModel, type ProviderImportDeclaration, type ProviderExportDeclaration,
  type ProviderMemberDeclaration, type ProviderTypeParameterDeclaration, type ProviderHeritageDeclaration,
  type ProviderPropertyName, type ProviderSignatureDeclaration, type ProviderParameterDeclaration,
  type ProviderTypeExpression, type SourcePrimitiveKind,
} from "./declarations.js";
import {
  collectProviderTypeFamilyRenderGroups, getProviderTypeFamilyVariantExportMap, providerTypeFamilyDefaultValueName,
  providerTypeFamilyDefaultTypeName, providerTypeFamilyIsAnyTypeName, providerTypeFamilyIsDefaultTypeName,
  getProviderExportName, type ProviderTypeFamilyRenderGroup, getProviderTypeFamilyVariantLocalName,
  getProviderTypeFamilyVariantNominalMemberName, getProviderPropertyNameText, isIdentifierText,
  getProviderRefKey,
} from "./model-names.js";
import {
  type ProviderVirtualCompilerMetadata, type ProviderRenderedFunctionSignature, type ProviderRenderedSourcePrimitive,
  renderProviderSourcePrimitiveMarker, createProviderRenderedFunctionSignature, renderProviderFunctionSignatureMarker,
} from "./model-markers.js";

export function renderProviderDeclarationModel(model: ProviderDeclarationModel) {
  const groups = collectProviderTypeFamilyRenderGroups(model.exports);
  const renderContext: ProviderRenderContext = {
    moduleSpecifier: model.moduleSpecifier,
    localDeclarationNameByExportName: getProviderLocalDeclarationNameByExportName(model.exports),
    typeFamilyVariantByProviderRefKey: getProviderTypeFamilyVariantExportMap(model.moduleSpecifier, groups),
    directDeclarations: new Map(),
    renderedFunctionSignatures: [],
    renderedSourcePrimitives: [],
  };
  const lines = (model.imports ?? []).map(renderProviderImportDeclaration);
  if (groups.size) {
    lines.push(`declare const ${providerTypeFamilyDefaultValueName}: unique symbol;`);
    lines.push(`type ${providerTypeFamilyDefaultTypeName} = typeof ${providerTypeFamilyDefaultValueName};`);
    lines.push(`type ${providerTypeFamilyIsAnyTypeName}<T> = 0 extends (1 & T) ? true : false;`);
    lines.push(`type ${providerTypeFamilyIsDefaultTypeName}<T> = ${providerTypeFamilyIsAnyTypeName}<T> extends true ? false : [T] extends [${providerTypeFamilyDefaultTypeName}] ? [${providerTypeFamilyDefaultTypeName}] extends [T] ? true : false : false;`);
  }
  const renderedFamilies = new Set<string>();
  for (const exportDeclaration of model.exports) {
    const family = exportDeclaration.sourceTypeFamily;
    if (!family) lines.push(renderProviderExportDeclaration(exportDeclaration, renderContext));
    else if (!renderedFamilies.has(family.exportName)) {
      const group = groups.get(family.exportName);
      if (!group) throw new Error("Missing provider type family");
      lines.push(renderProviderTypeFamilyDeclaration(group, renderContext));
      renderedFamilies.add(family.exportName);
    }
  }
  return Object.freeze({
    sourceText: (lines.join("\n") || "export {};") + "\n",
    compilerMetadata: snapshotProviderVirtualCompilerMetadata(renderContext),
  });
}

function snapshotProviderVirtualCompilerMetadata(context: ProviderRenderContext): ProviderVirtualCompilerMetadata {
  return Object.freeze({
    directDeclarations: Object.freeze([...context.directDeclarations].map(([id, localName]) =>
      Object.freeze({ id, localName }))),
    renderedFunctionSignatures: Object.freeze([...context.renderedFunctionSignatures]),
    renderedSourcePrimitives: Object.freeze([...context.renderedSourcePrimitives]),
  });
}

function renderProviderImportDeclaration(declaration: ProviderImportDeclaration): string {
  const typePrefix = declaration.typeOnly === true ? "type " : "";
  const defaultImport = declaration.defaultImport;
  if (declaration.namespaceImport !== undefined) {
    const defaultPrefix = defaultImport === undefined ? "" : `${defaultImport}, `;
    return `import ${typePrefix}${defaultPrefix}* as ${declaration.namespaceImport} from ${JSON.stringify(declaration.moduleSpecifier)};`;
  }
  const namedImports = declaration.namedImports ?? [];
  if (namedImports.length === 0 && defaultImport !== undefined) {
    return `import ${typePrefix}${defaultImport} from ${JSON.stringify(declaration.moduleSpecifier)};`;
  }
  const names = namedImports.map((request) => request.localName !== undefined && request.localName !== request.exportedName
    ? `${request.exportedName} as ${request.localName}`
    : request.exportedName).join(", ");
  const defaultPrefix = defaultImport === undefined ? "" : `${defaultImport}, `;
  return `import ${typePrefix}${defaultPrefix}{ ${names} } from ${JSON.stringify(declaration.moduleSpecifier)};`;
}

interface ProviderRenderContext {
  readonly moduleSpecifier: string;

  readonly localDeclarationNameByExportName: ReadonlyMap<string, string>;
  readonly typeFamilyVariantByProviderRefKey: ReadonlyMap<string, ProviderExportDeclaration>;

  readonly directDeclarations: Map<string, string>;
  readonly renderedFunctionSignatures: ProviderRenderedFunctionSignature[];
  readonly renderedSourcePrimitives: ProviderRenderedSourcePrimitive[];
  readonly declaration?: ProviderExportDeclaration;
  readonly member?: ProviderMemberDeclaration;
}

interface ProviderExportRenderOptions {
  readonly localName?: string;
  readonly localOnly?: boolean;
}

function renderProviderExportDeclaration(declaration: ProviderExportDeclaration, context: ProviderRenderContext, options: ProviderExportRenderOptions = {}): string {
  if (context.directDeclarations.has(declaration.id)) {
    throw new Error(`Provider declaration identity '${declaration.id}' was rendered more than once in one virtual artifact.`);
  }
  const declarationContext = withProviderRenderOwner(context, declaration);
  const declarationName = options.localName ?? declaration.name;
  context.directDeclarations.set(declaration.id, declarationName);
  const exportName = getProviderExportName(declaration);
  const isDefault = exportName === "default" || declaration.exportKind === "default";
  const directNamedExport = options.localOnly !== true && !isDefault && exportName === declarationName;
  const declarationPrefix = directNamedExport ? "export declare " : "declare ";
  const typePrefix = directNamedExport ? "export " : "";
  let rendered: string;
  switch (declaration.kind) {
    case "class": {
      const typeParameters = renderProviderTypeParameters(declaration.typeParameters ?? [], declarationContext, "type");
      rendered = `${declarationPrefix}class ${declarationName}${typeParameters}${renderProviderHeritage(declaration.heritage ?? [], "class", declarationContext)} {\n${renderProviderClassMembers(declaration, declarationContext)}\n}`;
      break;
    }
    case "interface": {
      const typeParameters = renderProviderTypeParameters(declaration.typeParameters ?? [], declarationContext, "type");
      rendered = `${typePrefix}interface ${declarationName}${typeParameters}${renderProviderHeritage(declaration.heritage ?? [], "interface", declarationContext)} {\n${renderProviderMembers(declaration.members ?? [], declarationContext)}\n}`;
      break;
    }
    case "function":
    case "namespace": {
      const signatures = renderProviderSignatures("", declaration.signatures ?? [], declarationContext);
      const members = renderProviderMembers((declaration.members ?? []).map(member =>
        member.kind === "property" || member.kind === "field" ? { ...member, readonly: true } : member), declarationContext);
      rendered = `${declarationPrefix}const ${declarationName}: {\n${signatures.map(signature => `  ${signature}`).join("\n")}\n${members}\n};`;
      break;
    }
    case "type": {
      const typeParameters = renderProviderTypeParameters(declaration.typeParameters ?? [], declarationContext, "type");
      rendered = `${typePrefix}type ${declarationName}${typeParameters} = ${renderProviderTypeExpression(declaration.type!, declarationContext)};`;
      break;
    }
    case "value":
      rendered = `${declarationPrefix}const ${declarationName}: ${renderProviderTypeExpression(declaration.type!, declarationContext)};`;
      break;
    case "enum":
      rendered = `${declarationPrefix}enum ${declarationName} {\n${(declaration.members ?? []).map((member) => `  ${renderProviderPropertyName(member.name)},`).join("\n")}\n}`;
      break;
  }
  if (options.localOnly === true || directNamedExport) {
    return rendered;
  }
  return `${rendered}\nexport { ${declarationName} as ${exportName} };`;
}

function withProviderRenderOwner(
  context: ProviderRenderContext,
  declaration: ProviderExportDeclaration,
  member?: ProviderMemberDeclaration,
): ProviderRenderContext {
  const { declaration: _previousDeclaration, member: _previousMember, ...shared } = context;
  return {
    ...shared,
    declaration,
    ...(member === undefined ? {} : { member }),
  };
}

function renderProviderTypeFamilyDeclaration(
  group: ProviderTypeFamilyRenderGroup,
  context: ProviderRenderContext,
  publicExport = true,
): string {
  const variants = [...group.variants].sort((left, right) => left.sourceTypeFamily!.typeArgumentCount - right.sourceTypeFamily!.typeArgumentCount);
  const maxVariant = variants[variants.length - 1]!;
  const minArity = variants[0]!.sourceTypeFamily!.typeArgumentCount;
  const maxArity = maxVariant.sourceTypeFamily!.typeArgumentCount;
  const maxTypeParameters = maxVariant.typeParameters ?? [];
  const variantDeclarations = renderProviderTypeFamilyLocalVariants({ ...group, variants }, context);
  const maxVariantContext = withProviderRenderOwner(context, maxVariant);
  const familyTypeParameters = maxArity === 0
    ? ""
    : `<${maxTypeParameters.map((parameter, index) => {
      const constraints = parameter.constraints ?? [];
      const constraintText = constraints.length === 0 ? "" : ` extends ${constraints.map((constraint) => renderProviderTypeExpression(constraint, maxVariantContext)).join(" & ")}`;
      const defaultText = index >= minArity ? ` = ${providerTypeFamilyDefaultTypeName}` : "";
      return `${parameter.name}${constraintText}${defaultText}`;
    }).join(", ")}>`;
  const aliasType = renderProviderTypeFamilyAliasType(variants, maxTypeParameters);
  const valueExport = publicExport ? renderProviderTypeFamilyValueExport(group.exportName, variants) : "";
  return `${variantDeclarations}\n${publicExport ? "export " : ""}type ${group.exportName}${familyTypeParameters} = ${aliasType};${valueExport}`;
}

function renderProviderTypeFamilyLocalVariants(group: ProviderTypeFamilyRenderGroup, context: ProviderRenderContext): string {
  return group.variants.map((variant) =>
    renderProviderExportDeclaration(variant, context, {
      localName: getProviderTypeFamilyVariantLocalName(variant),
      localOnly: true,
    })
  ).join("\n");
}

function renderProviderTypeFamilyValueExport(exportName: string, variants: readonly ProviderExportDeclaration[]): string {
  if (!variants.every((variant) => variant.kind === "class")) {
    return "";
  }
  const valueType = variants
    .map((variant) => `typeof ${getProviderTypeFamilyVariantLocalName(variant)}`)
    .join(" & ");
  return `\nexport declare const ${exportName}: ${valueType};`;
}

function renderProviderTypeFamilyAliasType(variants: readonly ProviderExportDeclaration[], maxTypeParameters: readonly ProviderTypeParameterDeclaration[]): string {
  const variantByArity = new Map(variants.map((variant) => [variant.sourceTypeFamily!.typeArgumentCount, variant]));
  const arities = [...variantByArity.keys()].sort((left, right) => left - right);
  let rendered = renderProviderTypeFamilyVariantReference(variantByArity.get(arities[arities.length - 1]!)!, maxTypeParameters);
  for (let index = arities.length - 2; index >= 0; index--) {
    const arity = arities[index]!;
    const nextParameter = maxTypeParameters[arity];
    if (nextParameter === undefined) {
      rendered = renderProviderTypeFamilyVariantReference(variantByArity.get(arity)!, maxTypeParameters);
      continue;
    }
    rendered = `${providerTypeFamilyIsDefaultTypeName}<${nextParameter.name}> extends true ? ${renderProviderTypeFamilyVariantReference(variantByArity.get(arity)!, maxTypeParameters)} : ${rendered}`;
  }
  return rendered;
}

function renderProviderTypeFamilyVariantReference(variant: ProviderExportDeclaration, maxTypeParameters: readonly ProviderTypeParameterDeclaration[]): string {
  const arity = variant.sourceTypeFamily!.typeArgumentCount;
  const name = getProviderTypeFamilyVariantLocalName(variant);
  if (arity === 0) {
    return name;
  }
  return `${name}<${maxTypeParameters.slice(0, arity).map((parameter) => parameter.name).join(", ")}>`;
}

function renderProviderHeritage(heritage: readonly ProviderHeritageDeclaration[], declarationKind: "class" | "interface", context: ProviderRenderContext): string {
  const extendsTypes = heritage.filter((clause) => clause.kind === "extends").map((clause) => renderProviderTypeExpression(
    clause.type,
    context,
    declarationKind === "class" ? providerTypeExpressionRenderValueHeritage : providerTypeExpressionRenderType,
  ));
  const implementsTypes = declarationKind === "class"
    ? heritage.filter((clause) => clause.kind === "implements").map((clause) => renderProviderTypeExpression(clause.type, context))
    : [];
  return [
    extendsTypes.length > 0 ? ` extends ${extendsTypes.join(", ")}` : "",
    implementsTypes.length > 0 ? ` implements ${implementsTypes.join(", ")}` : "",
  ].join("");
}

function renderProviderMembers(members: readonly ProviderMemberDeclaration[], context: ProviderRenderContext): string {
  return members.map((member) => `  ${renderProviderMember(member, context)}`).join("\n");
}

function renderProviderClassMembers(
  declaration: ProviderExportDeclaration,
  context: ProviderRenderContext,
): string {
  const members = renderProviderMembers(declaration.members ?? [], context);
  if (declaration.sourceTypeFamily === undefined) {
    return members;
  }
  const nominalMemberName = getProviderTypeFamilyVariantNominalMemberName(context.moduleSpecifier, declaration);
  if (
    (declaration.members ?? []).some((member) =>
      getProviderPropertyNameText(member.name) === nominalMemberName
    )
  ) {
    throw new Error(
      `Provider declaration identity '${declaration.id}' collides with host-owned type-family nominal member '${nominalMemberName}'.`,
    );
  }
  const nominalMember = `  private readonly ${nominalMemberName}: never;`;
  return members === "" ? nominalMember : `${nominalMember}\n${members}`;
}

function renderProviderMember(member: ProviderMemberDeclaration, context: ProviderRenderContext): string {
  const memberContext = withProviderRenderOwner(context, context.declaration!, member);
  const staticPrefix = member.static === true ? "static " : "";
  const readonlyPrefix = member.readonly === true ? "readonly " : "";
  const optionalSuffix = member.optional === true ? "?" : "";
  const name = renderProviderPropertyName(member.name);
  switch (member.kind) {
    case "constructor":
      return renderProviderSignatures("constructor", member.signatures ?? [{ id: member.id, parameters: [] }], memberContext, true).join("\n  ");
    case "method":
      return renderProviderSignatures(name, member.signatures ?? [], memberContext).map((signature) => `${staticPrefix}${signature}`).join("\n  ");
    case "property":
    case "field":
      return `${staticPrefix}${readonlyPrefix}${name}${optionalSuffix}: ${renderProviderTypeExpression(member.type!, memberContext)};`;
    case "indexer": {
      return member.signatures!.map((signature) => {
        const parameter = signature.parameters[0]!;
        return `${readonlyPrefix}[${renderProviderParameter(parameter, memberContext)}]: ${renderProviderTypeExpression(signature.returnType!, memberContext)};`;
      }).join("\n  ");
    }
  }
}

function renderProviderPropertyName(name: ProviderPropertyName): string {
  if (typeof name !== "string" && name.kind === "well-known-symbol") {
    return `[Symbol.${name.name}]`;
  }
  const text = typeof name === "string"
    ? name
    : name.kind === "number-literal"
      ? String(name.value)
      : name.text;
  return isIdentifierText(text) ? text : JSON.stringify(text);
}

function renderProviderSignatures(name: string, signatures: readonly ProviderSignatureDeclaration[], context: ProviderRenderContext, constructor = false): readonly string[] {
  return signatures.map((signature) => {
    const typeParameters = renderProviderTypeParameters(signature.typeParameters ?? [], context, "signature");
    const parameters = signature.parameters.map((parameter) => renderProviderParameter(parameter, context)).join(", ");
    const returnType = constructor ? "" : `: ${renderProviderTypeExpression(signature.returnType ?? { kind: "void" }, context)}`;
    const accessibility = constructor && (signature.accessibility === "protected" ||
      signature.accessibility === "protected-internal") ? "protected " : "";
    return `${accessibility}${name}${typeParameters}(${parameters})${returnType};`;
  });
}

function renderProviderTypeParameters(typeParameters: readonly ProviderTypeParameterDeclaration[], context: ProviderRenderContext, scope: "type" | "signature"): string {
  if (typeParameters.length === 0) {
    return "";
  }
  return `<${typeParameters.map((parameter) => {
    if (scope === "signature" && parameter.variance !== undefined) {
      throw new Error("Provider signature type parameters cannot declare type variance.");
    }
    const variance = parameter.variance === undefined ? "" : parameter.variance === "invariant" ? "in out " : `${parameter.variance} `;
    const constraints = parameter.constraints ?? [];
    const constraintText = constraints.length === 0 ? "" : ` extends ${constraints.map((constraint) => renderProviderTypeExpression(constraint, context)).join(" & ")}`;
    const defaultText = parameter.defaultType === undefined ? "" : ` = ${renderProviderTypeExpression(parameter.defaultType, context)}`;
    return `${variance}${parameter.name}${constraintText}${defaultText}`;
  }).join(", ")}>`;
}

function renderProviderParameter(parameter: ProviderParameterDeclaration, context: ProviderRenderContext): string {
  const restPrefix = parameter.rest === true ? "..." : "";
  const optionalSuffix = parameter.optional === true && parameter.rest !== true ? "?" : "";
  return `${restPrefix}${parameter.name}${optionalSuffix}: ${renderProviderTypeExpression(parameter.type, context)}`;
}

interface ProviderTypeExpressionRenderOptions {
  readonly providerRefPosition: "type" | "value-heritage";
}

const providerTypeExpressionRenderType: ProviderTypeExpressionRenderOptions = {
  providerRefPosition: "type",
};

const providerTypeExpressionRenderValueHeritage: ProviderTypeExpressionRenderOptions = {
  providerRefPosition: "value-heritage",
};

function renderProviderTypeExpression(type: ProviderTypeExpression, context: ProviderRenderContext, options: ProviderTypeExpressionRenderOptions = providerTypeExpressionRenderType): string {
  return renderProviderTypeExpressionWorker(type, providerTypePrecedenceNone, context, options);
}

const providerTypePrecedenceNone = 0;
const providerTypePrecedenceUnion = 1;
const providerTypePrecedenceIntersection = 2;
const providerTypePrecedencePostfix = 3;

function renderProviderTypeExpressionWorker(type: ProviderTypeExpression, parentPrecedence: number, context: ProviderRenderContext, options: ProviderTypeExpressionRenderOptions): string {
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
      return type.kind;
    case "source-primitive": {
      if (context.declaration === undefined) {
        throw new Error("Provider source primitive was rendered without an owning declaration.");
      }
      const marker = context.renderedSourcePrimitives.length;
      context.renderedSourcePrimitives.push(Object.freeze({ marker, exportId: context.declaration.id, primitive: type.name }));
      return `(${renderProviderSourcePrimitiveMarker(marker)}${renderSourcePrimitiveType(type.name)})`;
    }
    case "source-global":
      return type.typeArguments === undefined || type.typeArguments.length === 0
        ? `globalThis.${type.name}`
        : `globalThis.${type.name}<${type.typeArguments.map((typeArgument) => renderProviderTypeExpression(typeArgument, context)).join(", ")}>`;
    case "type-parameter":
      return type.name;
    case "array":
      return `${renderProviderTypeExpressionWorker(type.elementType, providerTypePrecedencePostfix, context, options)}[]`;
    case "tuple":
      return `[${type.elementTypes.map((elementType) => renderProviderTypeExpression(elementType, context)).join(", ")}]`;
    case "union": {
      const text = type.types.map((unionType) => renderProviderTypeExpressionWorker(unionType, providerTypePrecedenceUnion, context, options)).join(" | ");
      return parentPrecedence > providerTypePrecedenceUnion ? `(${text})` : text;
    }
    case "intersection": {
      const text = type.types.map((intersectionType) => renderProviderTypeExpressionWorker(intersectionType, providerTypePrecedenceIntersection, context, options)).join(" & ");
      return parentPrecedence > providerTypePrecedenceIntersection ? `(${text})` : text;
    }
    case "function": {
      if (context.declaration === undefined) {
        throw new Error(`Provider function type '${type.id}' was rendered without an owning declaration.`);
      }
      const marker = context.renderedFunctionSignatures.length;
      context.renderedFunctionSignatures.push(createProviderRenderedFunctionSignature(
        context.declaration,
        context.member,
        type,
        marker,
      ));
      const text = `${renderProviderTypeParameters(type.typeParameters ?? [], context, "signature")}(${type.parameters.map((parameter) => renderProviderParameter(parameter, context)).join(", ")}) => ${renderProviderTypeExpression(type.returnType, context)}`;
      const marked = `(${renderProviderFunctionSignatureMarker(marker)}${text})`;
      return parentPrecedence > providerTypePrecedenceNone ? `(${marked})` : marked;
    }

    case "literal":
      return type.value === null ? "null" : JSON.stringify(type.value);
    case "bigint-literal":
      return type.value + "n";
    case "provider-ref":
      const typeArgumentCount = type.typeArguments?.length ?? 0;
      const providerRefKey = getProviderRefKey(type.moduleSpecifier, type.exportName, typeArgumentCount);
      const familyVariant = context.typeFamilyVariantByProviderRefKey.get(providerRefKey);
      const providerRefName = type.moduleSpecifier === context.moduleSpecifier
        ? familyVariant === undefined
          ? context.localDeclarationNameByExportName.get(type.exportName) ?? type.exportName
          : renderProviderRefIdentifier(type.exportName, familyVariant, typeArgumentCount, options)
        : type.namespaceImport === undefined
            ? type.localName ?? type.exportName
            : `${type.namespaceImport}.${type.exportName}`;
      return type.typeArguments === undefined || type.typeArguments.length === 0
        ? providerRefName
        : `${providerRefName}<${type.typeArguments.map((typeArgument) => renderProviderTypeExpression(typeArgument, context)).join(", ")}>`;
  }
}

function renderProviderRefIdentifier(exportName: string, familyVariant: ProviderExportDeclaration | undefined, typeArgumentCount: number, options: ProviderTypeExpressionRenderOptions): string {
  if (familyVariant === undefined) {
    return exportName;
  }
  const family = familyVariant?.sourceTypeFamily;
  if (family === undefined || family.typeArgumentCount !== typeArgumentCount) {
    return exportName;
  }
  return options.providerRefPosition === "value-heritage"
    ? getProviderTypeFamilyVariantLocalName(familyVariant)
    : family.exportName;
}

function renderSourcePrimitiveType(name: SourcePrimitiveKind): string {
  switch (name) {
    case "bool":
      return "boolean";
    case "char":
      return "string";
    case "int64":
    case "uint64":
    case "int128":
    case "uint128":
      return "bigint";
    default:
      return "number";
  }
}

function getProviderLocalDeclarationNameByExportName(exports: readonly ProviderExportDeclaration[]): ReadonlyMap<string, string> {
  return new Map(exports
    .filter((declaration) => declaration.sourceTypeFamily === undefined)
    .map((declaration) => [getProviderExportName(declaration), declaration.name]));
}
