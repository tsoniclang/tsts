import {
  type ProviderModelReadContext, type ProviderModelGraphFrame, providerModelShapeFields,
  isArgumentPassingMode,
} from "./model-fields.js";
import {
  type ProviderDeclarationModel, type ProviderImportDeclaration, type ProviderRequestedExport,
  type ProviderExportDeclaration, type ProviderHeritageDeclaration, type ProviderMemberDeclaration,
  type ProviderSignatureDeclaration, type ProviderParameterDeclaration, type ProviderTypeParameterDeclaration,
  type ProviderTypeExpression,
} from "./declarations.js";
import {
  captureExactProviderModelRecord, readProviderModelField, pushProviderModelArray,
  snapshotProviderModelEvidence, isOptionalString, isOptionalBoolean,
  isProviderDeclarationKind, isValidProviderTypeFamilyShape, pushOptionalProviderModelNode,
  isProviderMemberKind, isValidProviderPropertyNameShape,
} from "./model-read.js";

export function pushProviderModelGraphChildren(
  reads: ProviderModelReadContext,
  stack: ProviderModelGraphFrame[],
  frame: ProviderModelGraphFrame,
): boolean {
  const nextDepth = frame.depth + 1;
  switch (frame.kind) {
    case "model": {
      const model = frame.value as ProviderDeclarationModel;
      if (!captureExactProviderModelRecord(reads, model, providerModelShapeFields.model, frame.path, frame.depth)) {
        return false;
      }
      const moduleSpecifier = readProviderModelField(reads, model, "moduleSpecifier");
      const providerModuleId = readProviderModelField(reads, model, "providerModuleId");
      const imports = readProviderModelField(reads, model, "imports");
      const exports = readProviderModelField(reads, model, "exports");
      const evidence = readProviderModelField(reads, model, "evidence");
      return typeof moduleSpecifier === "string"
        && typeof providerModuleId === "string"
        && pushProviderModelArray(reads, stack, imports, "import", nextDepth, true, frame.path + ".imports")
        && pushProviderModelArray(reads, stack, exports, "export", nextDepth, false, frame.path + ".exports")
        && snapshotProviderModelEvidence(reads, evidence, frame.path + ".evidence", nextDepth);
    }
    case "import": {
      const declaration = frame.value as ProviderImportDeclaration;
      if (!captureExactProviderModelRecord(reads, declaration, providerModelShapeFields.import, frame.path, frame.depth)) {
        return false;
      }
      const moduleSpecifier = readProviderModelField(reads, declaration, "moduleSpecifier");
      const defaultImport = readProviderModelField(reads, declaration, "defaultImport");
      const namespaceImport = readProviderModelField(reads, declaration, "namespaceImport");
      const typeOnly = readProviderModelField(reads, declaration, "typeOnly");
      const namedImports = readProviderModelField(reads, declaration, "namedImports");
      return typeof moduleSpecifier === "string"
        && isOptionalString(defaultImport)
        && isOptionalString(namespaceImport)
        && isOptionalBoolean(typeOnly)
        && pushProviderModelArray(reads, stack, namedImports, "requested-export", nextDepth, true, frame.path + ".namedImports");
    }
    case "requested-export": {
      const request = frame.value as ProviderRequestedExport;
      if (!captureExactProviderModelRecord(reads, request, providerModelShapeFields.requestedExport, frame.path, frame.depth)) {
        return false;
      }
      const exportedName = readProviderModelField(reads, request, "exportedName");
      const localName = readProviderModelField(reads, request, "localName");
      const requestKind = readProviderModelField(reads, request, "kind");
      return typeof exportedName === "string"
        && isOptionalString(localName)
        && (requestKind === undefined || requestKind === "type" || requestKind === "value" || requestKind === "unknown");
    }
    case "export": {
      const declaration = frame.value as ProviderExportDeclaration;
      if (!captureExactProviderModelRecord(reads, declaration, providerModelShapeFields.export, frame.path, frame.depth)) {
        return false;
      }
      const id = readProviderModelField(reads, declaration, "id");
      const name = readProviderModelField(reads, declaration, "name");
      const declarationKind = readProviderModelField(reads, declaration, "kind");
      const exportName = readProviderModelField(reads, declaration, "exportName");
      const exportKind = readProviderModelField(reads, declaration, "exportKind");
      const sourceTypeFamily = readProviderModelField(reads, declaration, "sourceTypeFamily");
      const documentation = readProviderModelField(reads, declaration, "documentation");
      const type = readProviderModelField(reads, declaration, "type");
      const typeParameters = readProviderModelField(reads, declaration, "typeParameters");
      const heritage = readProviderModelField(reads, declaration, "heritage");
      const members = readProviderModelField(reads, declaration, "members");
      const signatures = readProviderModelField(reads, declaration, "signatures");
      return typeof id === "string"
        && typeof name === "string"
        && isProviderDeclarationKind(declarationKind)
        && isOptionalString(exportName)
        && (exportKind === undefined || exportKind === "named" || exportKind === "default")
        && isValidProviderTypeFamilyShape(
          reads,
          sourceTypeFamily,
          frame.path + ".sourceTypeFamily",
          nextDepth,
        )
        && isOptionalString(documentation)
        && pushOptionalProviderModelNode(stack, type, "type", nextDepth, true, frame.path + ".type")
        && pushProviderModelArray(reads, stack, typeParameters, "type-parameter", nextDepth, true, frame.path + ".typeParameters")
        && pushProviderModelArray(reads, stack, heritage, "heritage", nextDepth, true, frame.path + ".heritage")
        && pushProviderModelArray(reads, stack, members, "member", nextDepth, true, frame.path + ".members")
        && pushProviderModelArray(reads, stack, signatures, "signature", nextDepth, true, frame.path + ".signatures");
    }
    case "heritage": {
      const heritage = frame.value as ProviderHeritageDeclaration;
      if (!captureExactProviderModelRecord(reads, heritage, providerModelShapeFields.heritage, frame.path, frame.depth)) {
        return false;
      }
      const heritageKind = readProviderModelField(reads, heritage, "kind");
      const type = readProviderModelField(reads, heritage, "type");
      return (heritageKind === "extends" || heritageKind === "implements")
        && pushOptionalProviderModelNode(stack, type, "type", nextDepth, false, frame.path + ".type");
    }
    case "member": {
      const member = frame.value as ProviderMemberDeclaration;
      if (!captureExactProviderModelRecord(reads, member, providerModelShapeFields.member, frame.path, frame.depth)) {
        return false;
      }
      const id = readProviderModelField(reads, member, "id");
      const memberKind = readProviderModelField(reads, member, "kind");
      const name = readProviderModelField(reads, member, "name");
      const staticMember = readProviderModelField(reads, member, "static");
      const readonlyMember = readProviderModelField(reads, member, "readonly");
      const optionalMember = readProviderModelField(reads, member, "optional");
      const documentation = readProviderModelField(reads, member, "documentation");
      const type = readProviderModelField(reads, member, "type");
      const signatures = readProviderModelField(reads, member, "signatures");
      return typeof id === "string"
        && isProviderMemberKind(memberKind)
        && isValidProviderPropertyNameShape(reads, name, frame.path + ".name", nextDepth)
        && isOptionalBoolean(staticMember)
        && isOptionalBoolean(readonlyMember)
        && isOptionalBoolean(optionalMember)
        && isOptionalString(documentation)
        && pushOptionalProviderModelNode(stack, type, "type", nextDepth, true, frame.path + ".type")
        && pushProviderModelArray(reads, stack, signatures, "signature", nextDepth, true, frame.path + ".signatures");
    }
    case "signature": {
      const signature = frame.value as ProviderSignatureDeclaration;
      if (!captureExactProviderModelRecord(reads, signature, providerModelShapeFields.signature, frame.path, frame.depth)) {
        return false;
      }
      const id = readProviderModelField(reads, signature, "id");
      const name = readProviderModelField(reads, signature, "name");
      const documentation = readProviderModelField(reads, signature, "documentation");
      const accessibility = readProviderModelField(reads, signature, "accessibility");
      const parameters = readProviderModelField(reads, signature, "parameters");
      const returnType = readProviderModelField(reads, signature, "returnType");
      const typeParameters = readProviderModelField(reads, signature, "typeParameters");
      return typeof id === "string"
        && isOptionalString(name)
        && isOptionalString(documentation)
        && isOptionalString(accessibility)
        && pushProviderModelArray(reads, stack, parameters, "parameter", nextDepth, false, frame.path + ".parameters")
        && pushOptionalProviderModelNode(stack, returnType, "type", nextDepth, true, frame.path + ".returnType")
        && pushProviderModelArray(reads, stack, typeParameters, "type-parameter", nextDepth, true, frame.path + ".typeParameters");
    }
    case "parameter": {
      const parameter = frame.value as ProviderParameterDeclaration;
      if (!captureExactProviderModelRecord(reads, parameter, providerModelShapeFields.parameter, frame.path, frame.depth)) {
        return false;
      }
      const name = readProviderModelField(reads, parameter, "name");
      const passingMode = readProviderModelField(reads, parameter, "passingMode");
      const optionalParameter = readProviderModelField(reads, parameter, "optional");
      const rest = readProviderModelField(reads, parameter, "rest");
      const type = readProviderModelField(reads, parameter, "type");
      const defaultType = readProviderModelField(reads, parameter, "defaultType");
      return typeof name === "string"
        && (passingMode === undefined || isArgumentPassingMode(passingMode))
        && isOptionalBoolean(optionalParameter)
        && isOptionalBoolean(rest)
        && pushOptionalProviderModelNode(stack, type, "type", nextDepth, false, frame.path + ".type")
        && pushOptionalProviderModelNode(stack, defaultType, "type", nextDepth, true, frame.path + ".defaultType");
    }
    case "type-parameter": {
      const parameter = frame.value as ProviderTypeParameterDeclaration;
      if (!captureExactProviderModelRecord(reads, parameter, providerModelShapeFields.typeParameter, frame.path, frame.depth)) {
        return false;
      }
      const name = readProviderModelField(reads, parameter, "name");
      const variance = readProviderModelField(reads, parameter, "variance");
      const constraints = readProviderModelField(reads, parameter, "constraints");
      const defaultType = readProviderModelField(reads, parameter, "defaultType");
      return typeof name === "string"
        && (variance === undefined
          || variance === "in"
          || variance === "out"
          || variance === "invariant")
        && pushProviderModelArray(reads, stack, constraints, "type", nextDepth, true, frame.path + ".constraints")
        && pushOptionalProviderModelNode(stack, defaultType, "type", nextDepth, true, frame.path + ".defaultType");
    }
    case "type":
      return pushProviderTypeExpressionChildren(reads, stack, frame.value as ProviderTypeExpression, nextDepth, frame.path);
  }
}

function pushProviderTypeExpressionChildren(
  reads: ProviderModelReadContext,
  stack: ProviderModelGraphFrame[],
  type: ProviderTypeExpression,
  depth: number,
  path: string,
): boolean {
  if (!captureExactProviderModelRecord(reads, type, providerModelShapeFields.anyType, path, depth)) {
    return false;
  }
  const typeKind = readProviderModelField(reads, type, "kind");
  if (typeof typeKind !== "string") {
    return false;
  }
  switch (typeKind) {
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
      return captureExactProviderModelRecord(reads, type, providerModelShapeFields.scalarType, path, depth);
    case "literal": {
      const literal = type as Extract<ProviderTypeExpression, { readonly kind: "literal" }>;
      if (!captureExactProviderModelRecord(reads, literal, providerModelShapeFields.literalType, path, depth)) {
        return false;
      }
      const value = readProviderModelField(reads, literal, "value");
      return value === null || typeof value === "string" || typeof value === "boolean" || typeof value === "number";
    }
    case "bigint-literal": {
      const literal = type as Extract<ProviderTypeExpression, { readonly kind: "bigint-literal" }>;
      if (!captureExactProviderModelRecord(reads, literal, providerModelShapeFields.literalType, path, depth)) {
        return false;
      }
      const value = readProviderModelField(reads, literal, "value");
      return typeof value === "string" && /^(?:0|-?[1-9][0-9]*)$/.test(value);
    }
    case "source-primitive":
    case "type-parameter": {
      const named = type as Extract<ProviderTypeExpression, { readonly kind: "source-primitive" | "type-parameter" }>;
      if (!captureExactProviderModelRecord(reads, named, providerModelShapeFields.namedType, path, depth)) {
        return false;
      }
      return typeof readProviderModelField(reads, named, "name") === "string";
    }
    case "source-global": {
      const reference = type as Extract<ProviderTypeExpression, { readonly kind: "source-global" }>;
      if (!captureExactProviderModelRecord(reads, reference, providerModelShapeFields.sourceGlobalType, path, depth)) {
        return false;
      }
      const name = readProviderModelField(reads, reference, "name");
      const typeArguments = readProviderModelField(reads, reference, "typeArguments");
      return typeof name === "string"
        && pushProviderModelArray(reads, stack, typeArguments, "type", depth, true, path + ".typeArguments");
    }
    case "array": {
      const arrayType = type as Extract<ProviderTypeExpression, { readonly kind: "array" }>;
      if (!captureExactProviderModelRecord(reads, arrayType, providerModelShapeFields.arrayType, path, depth)) {
        return false;
      }
      return pushOptionalProviderModelNode(
        stack,
        readProviderModelField(reads, arrayType, "elementType"),
        "type",
        depth,
        false,
        path + ".elementType",
      );
    }
    case "tuple": {
      const tuple = type as Extract<ProviderTypeExpression, { readonly kind: "tuple" }>;
      if (!captureExactProviderModelRecord(reads, tuple, providerModelShapeFields.tupleType, path, depth)) {
        return false;
      }
      return pushProviderModelArray(
        reads,
        stack,
        readProviderModelField(reads, tuple, "elementTypes"),
        "type",
        depth,
        false,
        path + ".elementTypes",
      );
    }
    case "union":
    case "intersection": {
      const composite = type as Extract<ProviderTypeExpression, { readonly kind: "union" | "intersection" }>;
      if (!captureExactProviderModelRecord(reads, composite, providerModelShapeFields.compositeType, path, depth)) {
        return false;
      }
      return pushProviderModelArray(
        reads,
        stack,
        readProviderModelField(reads, composite, "types"),
        "type",
        depth,
        false,
        path + ".types",
      );
    }
    case "function": {
      const functionType = type as Extract<ProviderTypeExpression, { readonly kind: "function" }>;
      if (!captureExactProviderModelRecord(reads, functionType, providerModelShapeFields.functionType, path, depth)) {
        return false;
      }
      const id = readProviderModelField(reads, functionType, "id");
      const parameters = readProviderModelField(reads, functionType, "parameters");
      const returnType = readProviderModelField(reads, functionType, "returnType");
      const typeParameters = readProviderModelField(reads, functionType, "typeParameters");
      return typeof id === "string"
        && pushProviderModelArray(reads, stack, parameters, "parameter", depth, false, path + ".parameters")
        && pushOptionalProviderModelNode(stack, returnType, "type", depth, false, path + ".returnType")
        && pushProviderModelArray(reads, stack, typeParameters, "type-parameter", depth, true, path + ".typeParameters");
    }
    case "provider-ref": {
      const reference = type as Extract<ProviderTypeExpression, { readonly kind: "provider-ref" }>;
      if (!captureExactProviderModelRecord(reads, reference, providerModelShapeFields.providerRefType, path, depth)) {
        return false;
      }
      const moduleSpecifier = readProviderModelField(reads, reference, "moduleSpecifier");
      const exportName = readProviderModelField(reads, reference, "exportName");
      const localName = readProviderModelField(reads, reference, "localName");
      const namespaceImport = readProviderModelField(reads, reference, "namespaceImport");
      const typeArguments = readProviderModelField(reads, reference, "typeArguments");
      return typeof moduleSpecifier === "string"
        && typeof exportName === "string"
        && isOptionalString(localName)
        && isOptionalString(namespaceImport)
        && pushProviderModelArray(reads, stack, typeArguments, "type", depth, true, path + ".typeArguments");
    }
    default:
      return false;
  }
}
