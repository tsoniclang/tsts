import type {
  ArgumentPassingFact, AttributeFact, DefaultValueFact, FieldFact, FlowStateFact, FunctionPointerFact,
  PointerFact, PointerOperationFact, RawPointerFact, RawPointerOperationFact, StructFact,
} from "./operation-api.js";
import { defineExtensionFactKey } from "./facts.js";

export const sourceSemanticsExtensionId = "tsts.source-semantics";

function key<Value extends object>(
  name: string,
  equals: (left: Value, right: Value) => boolean,
  snapshot: (fact: Value) => Value = fact => Object.freeze({ ...fact }),
) {
  return defineExtensionFactKey({ extensionId: sourceSemanticsExtensionId, name, equals, snapshot });
}

function sameElements<Value>(left: readonly Value[] | undefined, right: readonly Value[] | undefined,
  equal: (left: Value, right: Value) => boolean = Object.is): boolean {
  if (left === right) return true;
  if (!left || !right || left.length !== right.length) return false;
  return left.every((value, index) => {
    const other = right[index];
    return other !== undefined && equal(value, other);
  });
}

export const argumentPassingFactKey = key<ArgumentPassingFact>("argumentPassing",
  (left, right) => left.mode === right.mode && left.storageExpression === right.storageExpression);
export const functionPointerFactKey = key<FunctionPointerFact>("functionPointer",
  (left, right) => left.result === right.result && sameElements(left.parameters, right.parameters) && sameElements(left.abi, right.abi),
  value => Object.freeze({
    result: value.result, parameters: Object.freeze([...value.parameters]), abi: Object.freeze([...value.abi]),
  }));
export const pointerFactKey = key<PointerFact>("pointer",
  (left, right) => left.pointee === right.pointee && left.mutability === right.mutability);
export const rawPointerFactKey = key<RawPointerFact>("rawPointer", (left, right) => left.representation === right.representation);
export const pointerOperationFactKey = key<PointerOperationFact>("pointerOperation", pointerOperationFactEquals);
export const rawPointerOperationFactKey = key<RawPointerOperationFact>("rawPointerOperation", rawPointerOperationFactEquals);
export const fieldFactKey = key<FieldFact>("field", fieldFactEquals);
export const structFactKey = key<StructFact>("struct",
  (left, right) => left.valueType === right.valueType && sameElements(left.fields, right.fields, fieldFactEquals),
  value => Object.freeze({
    valueType: value.valueType, ...(value.fields && { fields: Object.freeze(value.fields.map(fieldFactKey.snapshot)) }),
  }));
export const attributeFactKey = key<AttributeFact>("attribute",
  (left, right) => left.target === right.target && left.attributeName === right.attributeName && sameElements(left.arguments, right.arguments),
  value => Object.freeze({
    target: value.target, attributeName: value.attributeName,
    ...(value.arguments && { arguments: Object.freeze([...value.arguments]) }),
  }));
export const defaultValueFactKey = key<DefaultValueFact>("defaultValue", (left, right) => left.type === right.type);
export const flowStateFactKey = key<FlowStateFact>("flowState", (left, right) => left.state === right.state);

function fieldFactEquals(left: FieldFact, right: FieldFact): boolean {
  return left.name === right.name
    && left.type === right.type
    && left.readonly === right.readonly;
}

function pointerOperationFactEquals(
  left: PointerOperationFact,
  right: PointerOperationFact,
): boolean {
  if (
    left.operation !== right.operation
    || left.call !== right.call
    || left.pointeeType !== right.pointeeType
    || left.explicitPointeeTypeNode !== right.explicitPointeeTypeNode
    || left.resultType !== right.resultType
  ) {
    return false;
  }
  switch (left.operation) {
    case "address-of":
      return right.operation === "address-of"
        && left.storageExpression === right.storageExpression
        && left.storageType === right.storageType
        && left.storageSymbol === right.storageSymbol
        && left.storageDeclaration === right.storageDeclaration
        && left.locationIdentity === right.locationIdentity;
    case "allocate":
      return right.operation === "allocate"
        && left.initialExpression === right.initialExpression
        && left.initialType === right.initialType
        && left.locationIdentity === right.locationIdentity;
    case "load":
      return right.operation === "load"
        && left.pointerExpression === right.pointerExpression
        && left.pointerType === right.pointerType;
    case "store":
      return right.operation === "store"
        && left.pointerExpression === right.pointerExpression
        && left.pointerType === right.pointerType
        && left.valueExpression === right.valueExpression
        && left.valueType === right.valueType;
    case "equal-pointer":
      return right.operation === "equal-pointer"
        && left.leftExpression === right.leftExpression
        && left.leftType === right.leftType
        && left.rightExpression === right.rightExpression
        && left.rightType === right.rightType;
    case "hash-pointer":
      return right.operation === "hash-pointer"
        && left.pointerExpression === right.pointerExpression
        && left.pointerType === right.pointerType;
    case "bind-pointer":
      return right.operation === "bind-pointer"
        && left.identityExpression === right.identityExpression
        && left.identityType === right.identityType
        && left.readExpression === right.readExpression
        && left.readType === right.readType
        && left.writeExpression === right.writeExpression
        && left.writeType === right.writeType
        && left.locationIdentity === right.locationIdentity;
    case "project-pointer":
      return right.operation === "project-pointer"
        && left.sourcePointeeType === right.sourcePointeeType
        && left.explicitSourcePointeeTypeNode === right.explicitSourcePointeeTypeNode
        && left.pointerExpression === right.pointerExpression
        && left.pointerType === right.pointerType
        && left.fromSourceExpression === right.fromSourceExpression
        && left.fromSourceType === right.fromSourceType
        && left.toSourceExpression === right.toSourceExpression
        && left.toSourceType === right.toSourceType;
  }
}

function rawPointerOperationFactEquals(
  left: RawPointerOperationFact,
  right: RawPointerOperationFact,
): boolean {
  if (
    left.operation !== right.operation
    || left.call !== right.call
    || left.resultType !== right.resultType
  ) {
    return false;
  }
  switch (left.operation) {
    case "bind-raw-pointer":
      return right.operation === "bind-raw-pointer"
        && left.identityExpression === right.identityExpression
        && left.identityType === right.identityType;
    case "equal-raw-pointer":
      return right.operation === "equal-raw-pointer"
        && left.leftExpression === right.leftExpression
        && left.leftType === right.leftType
        && left.rightExpression === right.rightExpression
        && left.rightType === right.rightType;
    case "hash-raw-pointer":
      return right.operation === "hash-raw-pointer"
        && left.pointerExpression === right.pointerExpression
        && left.pointerType === right.pointerType;
  }
}
