import type {
  TypeCheckerQueries, ExtensionDiagnosticWriter, ExtensionEvidence, Node, SourceAnalysisFactAccess,
  SourceCallMarkerDeclaration,
} from "./api.js";
import { pointerOperationFactKey, rawPointerOperationFactKey, sourceSemanticsExtensionId } from "./operation-keys.js";


export function recordPointerCall(
  facts: SourceAnalysisFactAccess, diagnostics: ExtensionDiagnosticWriter, checker: TypeCheckerQueries,
  call: Node, marker: SourceCallMarkerDeclaration, authored: readonly Node[], evidence: readonly ExtensionEvidence[],
) {
  const selected = checker.getResolvedCallInfo(call);
  if (selected?.outcome !== "applicable") return;
  const { sourceResultType: resultType, sourceArguments: inputs, sourceArgumentBindings: bindings } = selected;
  if (inputs.length !== bindings.length || bindings.some((binding, index) =>
    binding.sourceForm !== "value" || binding.sourceArgumentIndex !== index
    || binding.effectiveArgumentIndex !== index || binding.sourceParameterIndex !== index)) return;
  const selectedTypeArguments = selected.sourceSelectedMethodTypeArguments?.map(item => item.selectedType) ?? [];
  const [first, second, third] = inputs;
  const operation = marker.marker;
  switch (operation) {
    case "bind-raw-pointer":
      if (inputs.length === 1 && first) facts.set(call, rawPointerOperationFactKey, {
        operation, call, resultType, identityExpression: first.expression, identityType: first.type,
      }, evidence);
      return;
    case "hash-raw-pointer":
      if (inputs.length === 1 && first) facts.set(call, rawPointerOperationFactKey, {
        operation, call, resultType, pointerExpression: first.expression, pointerType: first.type,
      }, evidence);
      return;
    case "equal-raw-pointer":
      if (inputs.length === 2 && first && second) facts.set(call, rawPointerOperationFactKey, {
        operation, call, resultType, leftExpression: first.expression, leftType: first.type,
        rightExpression: second.expression, rightType: second.type,
      }, evidence);
      return;
  }

  const count = operation === "project-pointer" ? 2 : 1;
  const pointeeType = selectedTypeArguments[count - 1];
  if (selectedTypeArguments.length !== count || !pointeeType) {
    diagnostics.append({
      extensionId: sourceSemanticsExtensionId, numericCode: 9901103, category: "error", nodeOrSpan: call, evidence,
      extensionCode: "SOURCE_SEMANTICS_POINTER_TYPE_EVIDENCE_MISSING",
      message: marker.exportName + "(...) requires " + count + " exact selected pointer type argument" + (count === 1 ? "." : "s."),
    });
    return;
  }
  const explicitPointeeTypeNode = authored[count - 1];
  const identity = { call, resultType, pointeeType, ...(explicitPointeeTypeNode && { explicitPointeeTypeNode }) };
  if (!first) return;
  switch (operation) {
    case "address-of": {
      if (inputs.length !== 1) return;
      const storage = checker.getResolvedStorageInfo(first.expression);
      if (!storage?.writable) {
        diagnostics.append({
          extensionId: sourceSemanticsExtensionId, numericCode: 9901102, category: "error", nodeOrSpan: first.expression,
          evidence, extensionCode: "SOURCE_SEMANTICS_WRITABLE_STORAGE_REQUIRED",
          message: marker.exportName + "(...) requires writable storage.",
        });
        return;
      }
      facts.set(call, pointerOperationFactKey, {
        ...identity, operation, storageExpression: storage.storageExpression, storageType: storage.type,
        ...(storage.symbol && { storageSymbol: storage.symbol }),
        ...(storage.declaration && { storageDeclaration: storage.declaration }),
        locationIdentity: storage.storageExpression,
      }, evidence);
      break;
    }
    case "allocate":
      if (inputs.length === 1) facts.set(call, pointerOperationFactKey, {
        ...identity, operation, initialExpression: first.expression, initialType: first.type, locationIdentity: call,
      }, evidence);
      break;
    case "load":
    case "hash-pointer":
      if (inputs.length === 1) facts.set(call, pointerOperationFactKey, {
        ...identity, operation, pointerExpression: first.expression, pointerType: first.type,
      }, evidence);
      break;
    case "store":
      if (inputs.length === 2 && second) facts.set(call, pointerOperationFactKey, {
        ...identity, operation, pointerExpression: first.expression, pointerType: first.type,
        valueExpression: second.expression, valueType: second.type,
      }, evidence);
      break;
    case "equal-pointer":
      if (inputs.length === 2 && second) facts.set(call, pointerOperationFactKey, {
        ...identity, operation, leftExpression: first.expression, leftType: first.type,
        rightExpression: second.expression, rightType: second.type,
      }, evidence);
      break;
    case "bind-pointer":
      if (inputs.length === 3 && second && third) facts.set(call, pointerOperationFactKey, {
        ...identity, operation, identityExpression: first.expression, identityType: first.type,
        readExpression: second.expression, readType: second.type, writeExpression: third.expression,
        writeType: third.type, locationIdentity: first.expression,
      }, evidence);
      break;
    case "project-pointer": {
      const sourcePointeeType = selectedTypeArguments[0];
      const explicitSourcePointeeTypeNode = authored[0];
      if (sourcePointeeType && inputs.length === 3 && second && third) facts.set(call, pointerOperationFactKey, {
        ...identity, operation, sourcePointeeType,
        ...(explicitSourcePointeeTypeNode && { explicitSourcePointeeTypeNode }),
        pointerExpression: first.expression, pointerType: first.type, fromSourceExpression: second.expression,
        fromSourceType: second.type, toSourceExpression: third.expression, toSourceType: third.type,
      }, evidence);
      break;
    }
  }
}
