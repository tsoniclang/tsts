import {
  type ProviderModelSnapshotContext, type ProviderModelGraphNodeKind, type ProviderModelReadContext,
} from "./model-fields.js";
import {
  type ProviderDeclarationModel, type ProviderImportDeclaration, type ProviderRequestedExport,
  type ProviderExportDeclaration, type ProviderHeritageDeclaration, type ProviderMemberDeclaration,
  type ProviderPropertyName, type ProviderSignatureDeclaration, type ProviderParameterDeclaration,
  type ProviderTypeParameterDeclaration, type ProviderTypeExpression, type ProviderTypeFamilyDeclaration,
} from "./declarations.js";
import {
  readProviderModelField,
} from "./model-read.js";

export function snapshotProviderDeclarationModel(
  context: ProviderModelSnapshotContext,
  model: ProviderDeclarationModel,
): ProviderDeclarationModel {
  const cached = getProviderModelNodeSnapshot<ProviderDeclarationModel>(context, model, "model");
  if (cached !== undefined) {
    return cached;
  }
  const moduleSpecifier = readProviderModelField(context.reads, model, "moduleSpecifier");
  const providerModuleId = readProviderModelField(context.reads, model, "providerModuleId");
  const imports = readProviderModelField(context.reads, model, "imports");
  const exports = readProviderModelField(context.reads, model, "exports");
  const evidence = context.reads.evidenceSnapshot;
  const snapshot: ProviderDeclarationModel = {
    moduleSpecifier,
    providerModuleId,
    ...(imports === undefined
      ? {}
      : {
        imports: snapshotProviderModelArray(
          context,
          imports,
          "import",
          (entry) => snapshotProviderImportDeclaration(context, entry),
        ),
      }),
    exports: snapshotProviderModelArray(
      context,
      exports,
      "export",
      (entry) => snapshotProviderExportDeclaration(context, entry),
    ),
    ...(evidence === undefined ? {} : { evidence }),
  };
  setProviderModelNodeSnapshot(context, model, "model", snapshot);
  return snapshot;
}

function snapshotProviderImportDeclaration(
  context: ProviderModelSnapshotContext,
  declaration: ProviderImportDeclaration,
): ProviderImportDeclaration {
  const cached = getProviderModelNodeSnapshot<ProviderImportDeclaration>(context, declaration, "import");
  if (cached !== undefined) {
    return cached;
  }
  const moduleSpecifier = readProviderModelField(context.reads, declaration, "moduleSpecifier");
  const defaultImport = readProviderModelField(context.reads, declaration, "defaultImport");
  const namedImports = readProviderModelField(context.reads, declaration, "namedImports");
  const namespaceImport = readProviderModelField(context.reads, declaration, "namespaceImport");
  const typeOnly = readProviderModelField(context.reads, declaration, "typeOnly");
  const snapshot: ProviderImportDeclaration = {
    moduleSpecifier,
    ...(defaultImport === undefined ? {} : { defaultImport }),
    ...(namedImports === undefined
      ? {}
      : {
        namedImports: snapshotProviderModelArray(
          context,
          namedImports,
          "requested-export",
          (request) => snapshotProviderRequestedExport(context, request),
        ),
      }),
    ...(namespaceImport === undefined ? {} : { namespaceImport }),
    ...(typeOnly === undefined ? {} : { typeOnly }),
  };
  setProviderModelNodeSnapshot(context, declaration, "import", snapshot);
  return snapshot;
}

function snapshotProviderRequestedExport(
  context: ProviderModelSnapshotContext,
  request: ProviderRequestedExport,
): ProviderRequestedExport {
  const cached = getProviderModelNodeSnapshot<ProviderRequestedExport>(context, request, "requested-export");
  if (cached !== undefined) {
    return cached;
  }
  const exportedName = readProviderModelField(context.reads, request, "exportedName");
  const localName = readProviderModelField(context.reads, request, "localName");
  const requestKind = readProviderModelField(context.reads, request, "kind");
  const snapshot: ProviderRequestedExport = {
    exportedName,
    ...(localName === undefined ? {} : { localName }),
    ...(requestKind === undefined ? {} : { kind: requestKind }),
  };
  setProviderModelNodeSnapshot(context, request, "requested-export", snapshot);
  return snapshot;
}

function snapshotProviderExportDeclaration(
  context: ProviderModelSnapshotContext,
  declaration: ProviderExportDeclaration,
): ProviderExportDeclaration {
  const cached = getProviderModelNodeSnapshot<ProviderExportDeclaration>(context, declaration, "export");
  if (cached !== undefined) {
    return cached;
  }
  const id = readProviderModelField(context.reads, declaration, "id");
  const name = readProviderModelField(context.reads, declaration, "name");
  const exportName = readProviderModelField(context.reads, declaration, "exportName");
  const exportKind = readProviderModelField(context.reads, declaration, "exportKind");
  const sourceTypeFamily = readProviderModelField(context.reads, declaration, "sourceTypeFamily");
  const declarationKind = readProviderModelField(context.reads, declaration, "kind");
  const type = readProviderModelField(context.reads, declaration, "type");
  const typeParameters = readProviderModelField(context.reads, declaration, "typeParameters");
  const heritage = readProviderModelField(context.reads, declaration, "heritage");
  const members = readProviderModelField(context.reads, declaration, "members");
  const signatures = readProviderModelField(context.reads, declaration, "signatures");
  const documentation = readProviderModelField(context.reads, declaration, "documentation");
  const snapshot: ProviderExportDeclaration = {
    id,
    name,
    ...(exportName === undefined ? {} : { exportName }),
    ...(exportKind === undefined ? {} : { exportKind }),
    ...(sourceTypeFamily === undefined
      ? {}
      : { sourceTypeFamily: snapshotProviderTypeFamily(context, sourceTypeFamily) }),
    kind: declarationKind,
    ...(type === undefined ? {} : { type: snapshotProviderTypeExpression(context, type) }),
    ...(typeParameters === undefined || isCapturedProviderModelArrayEmpty(context.reads, typeParameters)
      ? {}
      : {
        typeParameters: snapshotProviderModelArray(
          context,
          typeParameters,
          "type-parameter",
          (parameter) => snapshotProviderTypeParameterDeclaration(context, parameter),
        ),
      }),
    ...(heritage === undefined || isCapturedProviderModelArrayEmpty(context.reads, heritage)
      ? {}
      : {
        heritage: snapshotProviderModelArray(
          context,
          heritage,
          "heritage",
          (entry) => snapshotProviderHeritageDeclaration(context, entry),
        ),
      }),
    ...(members === undefined
      ? {}
      : {
        members: snapshotProviderModelArray(
          context,
          members,
          "member",
          (member) => snapshotProviderMemberDeclaration(context, member),
        ),
      }),
    ...(signatures === undefined
      ? {}
      : {
        signatures: snapshotProviderModelArray(
          context,
          signatures,
          "signature",
          (signature) => snapshotProviderSignatureDeclaration(context, signature),
        ),
      }),
    ...(documentation === undefined ? {} : { documentation }),
  };
  setProviderModelNodeSnapshot(context, declaration, "export", snapshot);
  return snapshot;
}

function snapshotProviderHeritageDeclaration(
  context: ProviderModelSnapshotContext,
  heritage: ProviderHeritageDeclaration,
): ProviderHeritageDeclaration {
  const cached = getProviderModelNodeSnapshot<ProviderHeritageDeclaration>(context, heritage, "heritage");
  if (cached !== undefined) {
    return cached;
  }
  const heritageKind = readProviderModelField(context.reads, heritage, "kind");
  const type = readProviderModelField(context.reads, heritage, "type");
  const snapshot: ProviderHeritageDeclaration = {
    kind: heritageKind,
    type: snapshotProviderTypeExpression(context, type),
  };
  setProviderModelNodeSnapshot(context, heritage, "heritage", snapshot);
  return snapshot;
}

function snapshotProviderMemberDeclaration(
  context: ProviderModelSnapshotContext,
  member: ProviderMemberDeclaration,
): ProviderMemberDeclaration {
  const cached = getProviderModelNodeSnapshot<ProviderMemberDeclaration>(context, member, "member");
  if (cached !== undefined) {
    return cached;
  }
  const id = readProviderModelField(context.reads, member, "id");
  const name = readProviderModelField(context.reads, member, "name");
  const memberKind = readProviderModelField(context.reads, member, "kind");
  const staticMember = readProviderModelField(context.reads, member, "static");
  const readonlyMember = readProviderModelField(context.reads, member, "readonly");
  const optionalMember = readProviderModelField(context.reads, member, "optional");
  const type = readProviderModelField(context.reads, member, "type");
  const signatures = readProviderModelField(context.reads, member, "signatures");
  const documentation = readProviderModelField(context.reads, member, "documentation");
  const snapshot: ProviderMemberDeclaration = {
    id,
    name: snapshotProviderPropertyName(context, name),
    kind: memberKind,
    ...(staticMember === undefined ? {} : { static: staticMember }),
    ...(readonlyMember === undefined ? {} : { readonly: readonlyMember }),
    ...(optionalMember === undefined ? {} : { optional: optionalMember }),
    ...(type === undefined ? {} : { type: snapshotProviderTypeExpression(context, type) }),
    ...(signatures === undefined
      ? {}
      : {
        signatures: snapshotProviderModelArray(
          context,
          signatures,
          "signature",
          (signature) => snapshotProviderSignatureDeclaration(context, signature),
        ),
      }),
    ...(documentation === undefined ? {} : { documentation }),
  };
  setProviderModelNodeSnapshot(context, member, "member", snapshot);
  return snapshot;
}

function snapshotProviderPropertyName(
  context: ProviderModelSnapshotContext,
  name: ProviderMemberDeclaration["name"],
): ProviderMemberDeclaration["name"] {
  if (typeof name === "string") {
    return name;
  }
  const cached = context.propertyNames.get(name);
  if (cached !== undefined) {
    return cached;
  }
  const propertyKind = readProviderModelField(context.reads, name, "kind");
  let snapshot: ProviderPropertyName;
  switch (propertyKind) {
    case "identifier":
    case "string-literal": {
      const textualName = name as Extract<ProviderPropertyName, { readonly kind: "identifier" | "string-literal" }>;
      snapshot = {
        kind: propertyKind,
        text: readProviderModelField(context.reads, textualName, "text"),
      };
      break;
    }
    case "number-literal": {
      const numericName = name as Extract<ProviderPropertyName, { readonly kind: "number-literal" }>;
      snapshot = {
        kind: propertyKind,
        value: readProviderModelField(context.reads, numericName, "value"),
      };
      break;
    }
    case "well-known-symbol": {
      const symbolName = name as Extract<ProviderPropertyName, { readonly kind: "well-known-symbol" }>;
      snapshot = {
        kind: propertyKind,
        name: readProviderModelField(context.reads, symbolName, "name"),
      };
      break;
    }
  }
  const frozenSnapshot = Object.freeze(snapshot);
  context.propertyNames.set(name, frozenSnapshot);
  return frozenSnapshot;
}

function snapshotProviderSignatureDeclaration(
  context: ProviderModelSnapshotContext,
  signature: ProviderSignatureDeclaration,
): ProviderSignatureDeclaration {
  const cached = getProviderModelNodeSnapshot<ProviderSignatureDeclaration>(context, signature, "signature");
  if (cached !== undefined) {
    return cached;
  }
  const id = readProviderModelField(context.reads, signature, "id");
  const name = readProviderModelField(context.reads, signature, "name");
  const accessibility = readProviderModelField(context.reads, signature, "accessibility");
  const parameters = readProviderModelField(context.reads, signature, "parameters");
  const returnType = readProviderModelField(context.reads, signature, "returnType");
  const typeParameters = readProviderModelField(context.reads, signature, "typeParameters");
  const documentation = readProviderModelField(context.reads, signature, "documentation");
  const snapshot: ProviderSignatureDeclaration = {
    id,
    ...(name === undefined ? {} : { name }),
    ...(accessibility === undefined ? {} : { accessibility }),
    parameters: snapshotProviderModelArray(
      context,
      parameters,
      "parameter",
      (parameter) => snapshotProviderParameterDeclaration(context, parameter),
    ),
    ...(returnType === undefined ? {} : { returnType: snapshotProviderTypeExpression(context, returnType) }),
    ...(typeParameters === undefined
      ? {}
      : {
        typeParameters: snapshotProviderModelArray(
          context,
          typeParameters,
          "type-parameter",
          (parameter) => snapshotProviderTypeParameterDeclaration(context, parameter),
        ),
      }),
    ...(documentation === undefined ? {} : { documentation }),
  };
  setProviderModelNodeSnapshot(context, signature, "signature", snapshot);
  return snapshot;
}

function snapshotProviderParameterDeclaration(
  context: ProviderModelSnapshotContext,
  parameter: ProviderParameterDeclaration,
): ProviderParameterDeclaration {
  const cached = getProviderModelNodeSnapshot<ProviderParameterDeclaration>(context, parameter, "parameter");
  if (cached !== undefined) {
    return cached;
  }
  const name = readProviderModelField(context.reads, parameter, "name");
  const type = readProviderModelField(context.reads, parameter, "type");
  const passingMode = readProviderModelField(context.reads, parameter, "passingMode");
  const optionalParameter = readProviderModelField(context.reads, parameter, "optional");
  const rest = readProviderModelField(context.reads, parameter, "rest");
  const defaultType = readProviderModelField(context.reads, parameter, "defaultType");
  const snapshot: ProviderParameterDeclaration = {
    name,
    type: snapshotProviderTypeExpression(context, type),
    ...(passingMode === undefined ? {} : { passingMode }),
    ...(optionalParameter === undefined ? {} : { optional: optionalParameter }),
    ...(rest === undefined ? {} : { rest }),
    ...(defaultType === undefined ? {} : { defaultType: snapshotProviderTypeExpression(context, defaultType) }),
  };
  setProviderModelNodeSnapshot(context, parameter, "parameter", snapshot);
  return snapshot;
}

function snapshotProviderTypeParameterDeclaration(
  context: ProviderModelSnapshotContext,
  parameter: ProviderTypeParameterDeclaration,
): ProviderTypeParameterDeclaration {
  const cached = getProviderModelNodeSnapshot<ProviderTypeParameterDeclaration>(context, parameter, "type-parameter");
  if (cached !== undefined) {
    return cached;
  }
  const name = readProviderModelField(context.reads, parameter, "name");
  const constraints = readProviderModelField(context.reads, parameter, "constraints");
  const defaultType = readProviderModelField(context.reads, parameter, "defaultType");
  const variance = readProviderModelField(context.reads, parameter, "variance");
  const snapshot: ProviderTypeParameterDeclaration = {
    name,
    ...(constraints === undefined
      ? {}
      : {
        constraints: snapshotProviderModelArray(
          context,
          constraints,
          "type",
          (constraint) => snapshotProviderTypeExpression(context, constraint),
        ),
      }),
    ...(defaultType === undefined ? {} : { defaultType: snapshotProviderTypeExpression(context, defaultType) }),
    ...(variance === undefined ? {} : { variance }),
  };
  setProviderModelNodeSnapshot(context, parameter, "type-parameter", snapshot);
  return snapshot;
}

function snapshotProviderTypeExpression(
  context: ProviderModelSnapshotContext,
  type: ProviderTypeExpression,
): ProviderTypeExpression {
  const cached = getProviderModelNodeSnapshot<ProviderTypeExpression>(context, type, "type");
  if (cached !== undefined) {
    return cached;
  }
  const typeKind = readProviderModelField(context.reads, type, "kind");
  let snapshot: ProviderTypeExpression;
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
      snapshot = { kind: typeKind };
      break;
    case "source-primitive": {
      const sourcePrimitive = type as Extract<ProviderTypeExpression, { readonly kind: "source-primitive" }>;
      snapshot = {
        kind: typeKind,
        name: readProviderModelField(context.reads, sourcePrimitive, "name"),
      };
      break;
    }
    case "source-global": {
      const reference = type as Extract<ProviderTypeExpression, { readonly kind: "source-global" }>;
      const typeArguments = readProviderModelField(context.reads, reference, "typeArguments");
      snapshot = {
        kind: typeKind,
        name: readProviderModelField(context.reads, reference, "name"),
        ...(typeArguments === undefined
          ? {}
          : {
            typeArguments: snapshotProviderModelArray(
              context,
              typeArguments,
              "type",
              (argument) => snapshotProviderTypeExpression(context, argument),
            ),
          }),
      };
      break;
    }
    case "type-parameter": {
      const typeParameter = type as Extract<ProviderTypeExpression, { readonly kind: "type-parameter" }>;
      snapshot = {
        kind: typeKind,
        name: readProviderModelField(context.reads, typeParameter, "name"),
      };
      break;
    }
    case "array": {
      const arrayType = type as Extract<ProviderTypeExpression, { readonly kind: "array" }>;
      snapshot = {
        kind: typeKind,
        elementType: snapshotProviderTypeExpression(
          context,
          readProviderModelField(context.reads, arrayType, "elementType"),
        ),
      };
      break;
    }
    case "tuple": {
      const tuple = type as Extract<ProviderTypeExpression, { readonly kind: "tuple" }>;
      snapshot = {
        kind: typeKind,
        elementTypes: snapshotProviderModelArray(
          context,
          readProviderModelField(context.reads, tuple, "elementTypes"),
          "type",
          (elementType) => snapshotProviderTypeExpression(context, elementType),
        ),
      };
      break;
    }
    case "union":
    case "intersection": {
      const composite = type as Extract<ProviderTypeExpression, { readonly kind: "union" | "intersection" }>;
      snapshot = {
        kind: typeKind,
        types: snapshotProviderModelArray(
          context,
          readProviderModelField(context.reads, composite, "types"),
          "type",
          (compositeType) => snapshotProviderTypeExpression(context, compositeType),
        ),
      };
      break;
    }
    case "function": {
      const functionType = type as Extract<ProviderTypeExpression, { readonly kind: "function" }>;
      const id = readProviderModelField(context.reads, functionType, "id");
      const parameters = readProviderModelField(context.reads, functionType, "parameters");
      const returnType = readProviderModelField(context.reads, functionType, "returnType");
      const typeParameters = readProviderModelField(context.reads, functionType, "typeParameters");
      snapshot = {
        kind: typeKind,
        id,
        parameters: snapshotProviderModelArray(
          context,
          parameters,
          "parameter",
          (parameter) => snapshotProviderParameterDeclaration(context, parameter),
        ),
        returnType: snapshotProviderTypeExpression(context, returnType),
        ...(typeParameters === undefined
          ? {}
          : {
            typeParameters: snapshotProviderModelArray(
              context,
              typeParameters,
              "type-parameter",
              (parameter) => snapshotProviderTypeParameterDeclaration(context, parameter),
            ),
          }),
      };
      break;
    }
    case "literal": {
      const literal = type as Extract<ProviderTypeExpression, { readonly kind: "literal" }>;
      snapshot = {
        kind: typeKind,
        value: readProviderModelField(context.reads, literal, "value"),
      };
      break;
    }
    case "bigint-literal": {
      const literal = type as Extract<ProviderTypeExpression, { readonly kind: "bigint-literal" }>;
      snapshot = {
        kind: typeKind,
        value: readProviderModelField(context.reads, literal, "value"),
      };
      break;
    }
    case "provider-ref": {
      const reference = type as Extract<ProviderTypeExpression, { readonly kind: "provider-ref" }>;
      const moduleSpecifier = readProviderModelField(context.reads, reference, "moduleSpecifier");
      const exportName = readProviderModelField(context.reads, reference, "exportName");
      const localName = readProviderModelField(context.reads, reference, "localName");
      const namespaceImport = readProviderModelField(context.reads, reference, "namespaceImport");
      const typeArguments = readProviderModelField(context.reads, reference, "typeArguments");
      snapshot = {
        kind: typeKind,
        moduleSpecifier,
        exportName,
        ...(localName === undefined ? {} : { localName }),
        ...(namespaceImport === undefined ? {} : { namespaceImport }),
        ...(typeArguments === undefined
          ? {}
          : {
            typeArguments: snapshotProviderModelArray(
              context,
              typeArguments,
              "type",
              (argument) => snapshotProviderTypeExpression(context, argument),
            ),
          }),
      };
      break;
    }
  }
  setProviderModelNodeSnapshot(context, type, "type", snapshot);
  return snapshot;
}

function snapshotProviderTypeFamily(
  context: ProviderModelSnapshotContext,
  family: ProviderTypeFamilyDeclaration,
): ProviderTypeFamilyDeclaration {
  const cached = context.typeFamilies.get(family);
  if (cached !== undefined) {
    return cached;
  }
  const snapshot: ProviderTypeFamilyDeclaration = {
    exportName: readProviderModelField(context.reads, family, "exportName"),
    typeArgumentCount: readProviderModelField(context.reads, family, "typeArgumentCount"),
  };
  const frozenSnapshot = Object.freeze(snapshot);
  context.typeFamilies.set(family, frozenSnapshot);
  return frozenSnapshot;
}

function snapshotProviderModelArray<TSource, TSnapshot>(
  context: ProviderModelSnapshotContext,
  source: readonly TSource[],
  nodeKind: ProviderModelGraphNodeKind,
  snapshotEntry: (entry: TSource) => TSnapshot,
): readonly TSnapshot[] {
  const cached = context.arrays.get(source)?.get(nodeKind);
  if (cached !== undefined) {
    return cached as readonly TSnapshot[];
  }
  const captured = getCapturedProviderModelArrayValues(context.reads, source);
  const snapshot = Object.freeze(captured.map((entry) => snapshotEntry(entry as TSource)));
  let snapshotsByKind = context.arrays.get(source);
  if (snapshotsByKind === undefined) {
    snapshotsByKind = new Map();
    context.arrays.set(source, snapshotsByKind);
  }
  snapshotsByKind.set(nodeKind, snapshot as readonly unknown[]);
  return snapshot;
}

function isCapturedProviderModelArrayEmpty(
  reads: ProviderModelReadContext,
  source: readonly unknown[],
): boolean {
  return getCapturedProviderModelArrayValues(reads, source).length === 0;
}

function getCapturedProviderModelArrayValues(
  reads: ProviderModelReadContext,
  source: readonly unknown[],
): readonly unknown[] {
  const captured = reads.arrays.get(source);
  if (captured === undefined) {
    throw new Error("Validated provider model array capture invariant failed.");
  }
  return captured;
}

function getProviderModelNodeSnapshot<T>(
  context: ProviderModelSnapshotContext,
  source: object,
  nodeKind: ProviderModelGraphNodeKind,
): T | undefined {
  return context.nodes.get(source)?.get(nodeKind) as T | undefined;
}

function setProviderModelNodeSnapshot(
  context: ProviderModelSnapshotContext,
  source: object,
  nodeKind: ProviderModelGraphNodeKind,
  snapshot: unknown,
): void {
  if (typeof snapshot !== "object" || snapshot === null) {
    throw new Error("Provider model node snapshot invariant failed.");
  }
  const frozenSnapshot = Object.freeze(snapshot);
  let snapshotsByKind = context.nodes.get(source);
  if (snapshotsByKind === undefined) {
    snapshotsByKind = new Map();
    context.nodes.set(source, snapshotsByKind);
  }
  snapshotsByKind.set(nodeKind, frozenSnapshot);
}
