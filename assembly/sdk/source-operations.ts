import type {
  AstReader, TypeCheckerQueries, ExtensionDiagnosticWriter, ExtensionEvidence, ExtensionFactKey, FieldFact, Node,
  SourceAnalysisFactAccess, SourceCallMarkerDeclaration, SourceTypeMarkerDeclaration,
} from "./api.js";
import {
  argumentPassingFactKey, attributeFactKey, defaultValueFactKey, fieldFactKey, flowStateFactKey,
  functionPointerFactKey, pointerFactKey, rawPointerFactKey, sourceSemanticsExtensionId, structFactKey,
} from "./operation-keys.js";
import { recordPointerCall } from "./pointer-operations.js";

function markerEvidence(exportName: string) {
  return [{ message: "source semantics marker", details: { exportName } }];
}

export function recordType(
  ast: AstReader, facts: SourceAnalysisFactAccess, node: Node, name: Node, marker: SourceTypeMarkerDeclaration,
) {
  const evidence = markerEvidence(marker.exportName);
  const args = ast.typeArguments(node);
  const [first, second] = args;
  function record<Value>(key: ExtensionFactKey<Value>, value: NoInfer<Value>) {
    facts.set(node, key, value, evidence);
    facts.set(name, key, value, evidence);
  }
  switch (marker.marker) {
    case "raw-pointer":
      if (!args.length) record(rawPointerFactKey, { representation: "opaque-identity" });
      break;
    case "pointer":
      if (args.length === 1 && first) record(pointerFactKey, { pointee: first, mutability: "readwrite" });
      break;
    case "function-pointer":
      if (args.length === 2 && first && second) {
        const parameters = ast.is.IsTupleTypeNode(first) ? ast.elements(first) : [first];
        record(functionPointerFactKey, { parameters, result: second, abi: ["target-default"] });
      }
      break;
    case "fixed-array":
    case "js-string":
      break;
  }
}

function initializerOwner(ast: AstReader, node: Node) {
  const parent = ast.parent(node);
  if (!parent) return undefined;
  const owner = ast.as.AsVariableDeclaration(parent) ?? ast.as.AsPropertyDeclaration(parent)
    ?? ast.as.AsPropertyAssignment(parent);
  return owner?.Initializer === node ? parent : undefined;
}

function recordField(
  ast: AstReader, facts: SourceAnalysisFactAccess, call: Node, type: Node, evidence: readonly ExtensionEvidence[],
) {
  const owner = initializerOwner(ast, call);
  if (!owner || !ast.is.IsPropertyAssignment(owner) && !ast.is.IsPropertyDeclaration(owner)) return;
  const name = ast.name(owner);
  if (!name || !ast.is.IsIdentifier(name) && !ast.is.IsStringLiteral(name) && !ast.is.IsNumericLiteral(name)) return;
  const fact: FieldFact = { name: ast.text(name), type };
  facts.set(call, fieldFactKey, fact, evidence);
  facts.set(owner, fieldFactKey, fact, evidence);
  facts.set(name, fieldFactKey, fact, evidence);
}

function attributeName(ast: AstReader, target: Node) {
  let current = ast.typeReferenceName(target) ?? target;
  const names: string[] = [];
  while (ast.is.IsQualifiedName(current)) {
    const qualified = ast.as.AsQualifiedName(current);
    if (!qualified?.Left || !qualified.Right) throw new Error("Incomplete qualified attribute type");
    names.push(ast.text(qualified.Right));
    current = qualified.Left;
  }
  names.push(ast.text(current));
  return names.reverse().join(".");
}

export function recordCall(
  ast: AstReader, checker: TypeCheckerQueries, facts: SourceAnalysisFactAccess, diagnostics: ExtensionDiagnosticWriter,
  call: Node, declaration: SourceCallMarkerDeclaration,
) {
  const { marker, exportName } = declaration;
  const evidence = markerEvidence(exportName);
  const args = ast.arguments(call);
  const types = ast.typeArguments(call);
  const singleArgument = args.length === 1 ? args[0] : undefined;
  const singleType = types.length === 1 ? types[0] : undefined;

  function recordInitializer<Value>(key: ExtensionFactKey<Value>, value: NoInfer<Value>) {
    facts.set(call, key, value, evidence);
    const owner = initializerOwner(ast, call);
    if (!owner) return;
    facts.set(owner, key, value, evidence);
    const symbol = checker.getSymbolAtLocation(ast.name(owner));
    if (symbol) facts.set(symbol, key, value, evidence);
  }

  switch (marker) {
    case "field":
      if (singleType && !args.length) recordField(ast, facts, call, singleType, evidence);
      return;
    case "struct": {
      if (!singleArgument) return;
      const fields: FieldFact[] = [];
      if (ast.is.IsObjectLiteralExpression(singleArgument)) {
        for (const property of ast.properties(singleArgument)) {
          const field = facts.get(property, fieldFactKey);
          if (field) fields.push(field);
        }
      }
      recordInitializer(structFactKey, { valueType: true, fields });
      return;
    }
    case "attribute":
      if (singleType) recordInitializer(attributeFactKey, {
        target: singleType, attributeName: attributeName(ast, singleType), arguments: args,
      });
      return;
    case "default-value":
      if (singleType && !args.length) recordInitializer(defaultValueFactKey, { type: singleType });
      return;
    case "shared-borrow":
    case "mutable-borrow":
    case "move": {
      if (!singleArgument) return;
      const state = marker === "move" ? "moved" : marker === "shared-borrow" ? "borrowed-shared" : "borrowed-mut";
      facts.set(call, flowStateFactKey, { state }, evidence);
      facts.set(singleArgument, flowStateFactKey, { state }, evidence);
      return;
    }
    case "read-only-reference":
    case "read-write-reference":
    case "write-only-reference": {
      if (!singleArgument) return;
      const storage = checker.getResolvedStorageInfo(singleArgument);
      if (!storage || marker !== "read-only-reference" && !storage.writable) {
        diagnostics.append({
          extensionId: sourceSemanticsExtensionId, extensionCode: "SOURCE_SEMANTICS_NON_STORAGE_ARGUMENT",
          numericCode: 9901101, category: "error", message: exportName + "(...) requires a storage expression.",
          nodeOrSpan: singleArgument, evidence,
        });
        return;
      }
      const mode = marker === "read-only-reference" ? "byref-readonly" :
        marker === "read-write-reference" ? "byref-readwrite" : "byref-writeonly-must-init";
      facts.set(call, argumentPassingFactKey, { mode, storageExpression: singleArgument }, evidence);
      facts.set(singleArgument, argumentPassingFactKey, { mode, storageExpression: singleArgument }, evidence);
      return;
    }
    case "address-of":
    case "allocate":
    case "load":
    case "store":
    case "equal-pointer":
    case "hash-pointer":
    case "bind-pointer":
    case "project-pointer":
    case "bind-raw-pointer":
    case "equal-raw-pointer":
    case "hash-raw-pointer":
      recordPointerCall(facts, diagnostics, checker, call, declaration, types, evidence);
      return;
    case "memory-value-layout":
    case "memory-array-layout":
    case "memory-field-layout":
    case "memory-field-binding":
    case "memory-record-binding":
    case "memory-size":
    case "memory-alignment":
    case "memory-stride":
    case "memory-field-offset":
    case "js-string":
      return;
    default: {
      const unsupported: never = marker;
      throw new Error("Unrecognized source marker " + unsupported);
    }
  }
}
