import {
  type ProviderModelReadContext, type ProviderModelGraphFrame, type ProviderModelGraphNodeKind,
  type ProviderModelFieldName, providerModelFieldNames, type InvalidProviderDeclarationModelGraphValidation,
  providerModelShapeFields, providerModelReadFailure,
} from "./model-fields.js";
import {
  providerDeclarationModelLimits,
} from "./provider-limits.js";
import {
  snapshotProviderEvidenceArray,
} from "./evidence.js";

export function pushProviderModelArray(
  reads: ProviderModelReadContext,
  stack: ProviderModelGraphFrame[],
  values: unknown,
  kind: ProviderModelGraphNodeKind,
  depth: number,
  optional: boolean,
  path: string,
): boolean {
  if (values === undefined) {
    return optional;
  }
  if (typeof values !== "object" || values === null) {
    return false;
  }
  const cached = reads.arrays.get(values);
  if (cached !== undefined) {
    return scheduleCapturedProviderModelArray(reads, stack, values, cached, kind, depth, path);
  }
  const classification = classifyProviderModelArray(values);
  if (classification !== "array") {
    if (classification === "invalid") {
      setProviderModelReadFailure(reads, { kind: "invalid", reason: "shape", path, depth });
    }
    return false;
  }
  const captured = captureProviderModelArrayValues(reads, values as readonly unknown[], path, depth);
  if (captured === undefined) {
    return false;
  }
  return scheduleCapturedProviderModelArray(reads, stack, values, captured, kind, depth, path);
}

function scheduleCapturedProviderModelArray(
  reads: ProviderModelReadContext,
  stack: ProviderModelGraphFrame[],
  source: object,
  captured: readonly unknown[],
  kind: ProviderModelGraphNodeKind,
  depth: number,
  path: string,
): boolean {
  if (reads.traversalMode === "complexity") {
    stack.push({ kind, value: source, depth, path, complexityArray: true });
    return true;
  }
  let statesByKind = reads.arrayTraversal.get(source);
  if (statesByKind === undefined) {
    statesByKind = new Map();
    reads.arrayTraversal.set(source, statesByKind);
  }
  let state = statesByKind.get(kind);
  if (state === undefined) {
    state = { activePath: path, complete: false };
    statesByKind.set(kind, state);
  } else if (state.complete) {
    return true;
  } else if (state.activePath !== undefined) {
    setProviderModelReadFailure(reads, {
      kind: "invalid",
      reason: "cycle",
      path,
      firstPath: state.activePath,
      depth,
    });
    return false;
  } else {
    state.activePath = path;
  }
  stack.push({ kind, value: source, depth, path, arrayExit: true });
  for (let index = captured.length - 1; index >= 0; index--) {
    stack.push({ kind, value: captured[index], depth, path: path + "[" + index + "]" });
  }
  return true;
}

export function completeProviderModelArrayTraversal(
  reads: ProviderModelReadContext,
  frame: ProviderModelGraphFrame,
): void {
  const state = reads.arrayTraversal.get(frame.value as object)?.get(frame.kind);
  if (state === undefined || state.activePath === undefined || state.complete) {
    throw new Error("Provider model array traversal invariant failed.");
  }
  state.activePath = undefined;
  state.complete = true;
}

function captureProviderModelArrayValues(
  reads: ProviderModelReadContext,
  values: readonly unknown[],
  path: string,
  depth: number,
): readonly unknown[] | undefined {
  const cached = reads.arrays.get(values);
  if (cached !== undefined) {
    return cached;
  }
  let prototype: object | null;
  let lengthDescriptor: PropertyDescriptor | undefined;
  try {
    prototype = Object.getPrototypeOf(values);
    lengthDescriptor = Object.getOwnPropertyDescriptor(values, "length");
  } catch {
    setProviderModelReadFailure(reads, { kind: "invalid", reason: "shape", path, depth });
    return undefined;
  }
  if (prototype !== Array.prototype
    || lengthDescriptor === undefined
    || !("value" in lengthDescriptor)
    || lengthDescriptor.writable !== true
    || lengthDescriptor.enumerable !== false
    || lengthDescriptor.configurable !== false) {
    setProviderModelReadFailure(reads, { kind: "invalid", reason: "shape", path, depth });
    return undefined;
  }
  const length = lengthDescriptor.value;
  if (typeof length !== "number" || Number.isNaN(length) || length < 0 || !Number.isInteger(length)) {
    setProviderModelReadFailure(reads, { kind: "invalid", reason: "shape", path, depth });
    return undefined;
  }
  if (!Number.isSafeInteger(length)
    || length > providerDeclarationModelLimits.maxPhysicalNodeAndArrayEntries
    || reads.physicalNodeAndArrayEntryCount
      > providerDeclarationModelLimits.maxPhysicalNodeAndArrayEntries - length) {
    setProviderModelReadFailure(reads, {
      kind: "invalid",
      reason: "complexity",
      path,
      depth,
      limit: providerDeclarationModelLimits.maxPhysicalNodeAndArrayEntries,
    });
    return undefined;
  }
  let ownKeys: readonly PropertyKey[];
  try {
    ownKeys = Reflect.ownKeys(values);
  } catch {
    setProviderModelReadFailure(reads, { kind: "invalid", reason: "shape", path, depth });
    return undefined;
  }
  if (ownKeys.length !== length + 1
    || ownKeys.some((key) => typeof key !== "string"
      || key !== "length" && !isExactProviderModelArrayIndex(key, length))) {
    setProviderModelReadFailure(reads, { kind: "invalid", reason: "shape", path, depth });
    return undefined;
  }
  reads.physicalNodeAndArrayEntryCount += length;
  const captured = new Array<unknown>(length);
  try {
    for (let index = 0; index < length; index++) {
      const descriptor = Object.getOwnPropertyDescriptor(values, String(index));
      if (descriptor === undefined || !("value" in descriptor) || descriptor.enumerable !== true) {
        setProviderModelReadFailure(reads, { kind: "invalid", reason: "shape", path: `${path}[${index}]`, depth });
        return undefined;
      }
      captured[index] = descriptor.value;
    }
  } catch {
    setProviderModelReadFailure(reads, { kind: "invalid", reason: "shape", path, depth });
    return undefined;
  }
  reads.arrays.set(values, captured);
  return captured;
}

function isExactProviderModelArrayIndex(value: string, length: number): boolean {
  if (value === "0") {
    return length > 0;
  }
  if (value.length === 0 || value.charCodeAt(0) === 48) {
    return false;
  }
  const index = Number(value);
  return Number.isSafeInteger(index) && index >= 0 && index < length && String(index) === value;
}

export function pushOptionalProviderModelNode(
  stack: ProviderModelGraphFrame[],
  value: unknown,
  kind: ProviderModelGraphNodeKind,
  depth: number,
  optional: boolean,
  path: string,
): boolean {
  if (value === undefined) {
    return optional;
  }
  stack.push({ kind, value, depth, path });
  return true;
}

function classifyProviderModelArray(value: object): "array" | "not-array" | "invalid" {
  try {
    return Array.isArray(value) ? "array" : "not-array";
  } catch {
    return "invalid";
  }
}

export function isProviderModelRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object"
    && value !== null
    && classifyProviderModelArray(value) === "not-array";
}

export function captureExactProviderModelRecord(
  reads: ProviderModelReadContext,
  value: unknown,
  allowedFields: ReadonlySet<ProviderModelFieldName>,
  path: string,
  depth: number,
): value is Record<string, unknown> {
  if (!isProviderModelRecord(value)) {
    setProviderModelReadFailure(reads, { kind: "invalid", reason: "shape", path, depth });
    return false;
  }
  let fields = reads.fields.get(value);
  let fieldNames = reads.fieldNames.get(value);
  if (fields === undefined || fieldNames === undefined) {
    let prototype: object | null;
    let ownKeys: readonly PropertyKey[];
    try {
      prototype = Object.getPrototypeOf(value);
      ownKeys = Reflect.ownKeys(value);
    } catch {
      setProviderModelReadFailure(reads, { kind: "invalid", reason: "shape", path, depth });
      return false;
    }
    if (prototype !== Object.prototype && prototype !== null) {
      setProviderModelReadFailure(reads, { kind: "invalid", reason: "shape", path, depth });
      return false;
    }
    fields = new Map();
    const names: ProviderModelFieldName[] = [];
    try {
      for (const key of ownKeys) {
        if (typeof key !== "string" || !providerModelFieldNames.has(key as ProviderModelFieldName)) {
          setProviderModelReadFailure(reads, { kind: "invalid", reason: "shape", path, depth });
          return false;
        }
        const fieldName = key as ProviderModelFieldName;
        const descriptor = Object.getOwnPropertyDescriptor(value, fieldName);
        if (descriptor === undefined || descriptor.enumerable !== true) {
          setProviderModelReadFailure(reads, { kind: "invalid", reason: "shape", path: `${path}.${fieldName}`, depth: depth + 1 });
          return false;
        }
        let fieldValue: unknown;
        if ("value" in descriptor) {
          fieldValue = descriptor.value;
        } else if (typeof descriptor.get === "function") {
          fieldValue = Reflect.apply(descriptor.get, value, []);
        } else {
          setProviderModelReadFailure(reads, { kind: "invalid", reason: "shape", path: `${path}.${fieldName}`, depth: depth + 1 });
          return false;
        }
        names.push(fieldName);
        fields.set(fieldName, fieldValue);
      }
    } catch {
      setProviderModelReadFailure(reads, { kind: "invalid", reason: "shape", path, depth });
      return false;
    }
    fieldNames = names;
    reads.fields.set(value, fields);
    reads.fieldNames.set(value, fieldNames);
  }
  for (const fieldName of fieldNames) {
    if (!allowedFields.has(fieldName)) {
      setProviderModelReadFailure(reads, { kind: "invalid", reason: "shape", path: `${path}.${fieldName}`, depth: depth + 1 });
      return false;
    }
  }
  return true;
}

export function reserveProviderModelPhysicalNode(
  reads: ProviderModelReadContext,
  value: object,
  path: string,
  depth: number,
): boolean {
  if (reads.physicalNodes.has(value)) {
    return true;
  }
  if (!reserveProviderModelPhysicalEntries(reads, 1, path, depth)) {
    return false;
  }
  reads.physicalNodes.add(value);
  return true;
}

function reserveProviderModelPhysicalEntries(
  reads: ProviderModelReadContext,
  count: number,
  path: string,
  depth: number,
): boolean {
  if (!Number.isSafeInteger(count)
    || count < 0
    || count > providerDeclarationModelLimits.maxPhysicalNodeAndArrayEntries - reads.physicalNodeAndArrayEntryCount) {
    setProviderModelReadFailure(reads, {
      kind: "invalid",
      reason: "complexity",
      path,
      depth,
      limit: providerDeclarationModelLimits.maxPhysicalNodeAndArrayEntries,
    });
    return false;
  }
  reads.physicalNodeAndArrayEntryCount += count;
  return true;
}

function reserveProviderModelScalarCodeUnits(
  reads: ProviderModelReadContext,
  count: number,
  path: string,
  depth: number,
  aggregateOnly = false,
): boolean {
  const limit = aggregateOnly || count <= providerDeclarationModelLimits.maxStringCodeUnits
    ? providerDeclarationModelLimits.maxPhysicalScalarCodeUnits
    : providerDeclarationModelLimits.maxStringCodeUnits;
  if (!Number.isSafeInteger(count)
    || count < 0
    || (!aggregateOnly && count > providerDeclarationModelLimits.maxStringCodeUnits)
    || count > providerDeclarationModelLimits.maxPhysicalScalarCodeUnits - reads.totalScalarCodeUnitCount) {
    setProviderModelReadFailure(reads, {
      kind: "invalid",
      reason: "complexity",
      path,
      depth,
      limit,
    });
    return false;
  }
  reads.totalScalarCodeUnitCount += count;
  return true;
}

function setProviderModelReadFailure(
  reads: ProviderModelReadContext,
  failure: InvalidProviderDeclarationModelGraphValidation,
): void {
  if (reads.failure === undefined) {
    reads.failure = failure;
  }
}

export function isOptionalString(value: unknown): boolean {
  return value === undefined || typeof value === "string";
}

export function isOptionalBoolean(value: unknown): boolean {
  return value === undefined || typeof value === "boolean";
}

export function isValidProviderPropertyNameShape(
  reads: ProviderModelReadContext,
  value: unknown,
  path: string,
  depth: number,
): boolean {
  if (typeof value === "string") {
    return true;
  }
  if (!isProviderModelRecord(value) || !reserveProviderModelPhysicalNode(reads, value, path, depth)) {
    return false;
  }
  if (!captureExactProviderModelRecord(
    reads,
    value,
    providerModelShapeFields.anyProperty,
    path,
    depth,
  )) {
    return false;
  }
  const propertyKind = readProviderModelField(reads, value, "kind");
  switch (propertyKind) {
    case "identifier":
    case "string-literal":
      return captureExactProviderModelRecord(reads, value, providerModelShapeFields.propertyIdentifier, path, depth)
        && typeof readProviderModelField(reads, value, "text") === "string";
    case "number-literal":
      return captureExactProviderModelRecord(reads, value, providerModelShapeFields.propertyNumber, path, depth)
        && typeof readProviderModelField(reads, value, "value") === "number";
    case "well-known-symbol":
      return captureExactProviderModelRecord(reads, value, providerModelShapeFields.propertySymbol, path, depth)
        && typeof readProviderModelField(reads, value, "name") === "string";
    default:
      return false;
  }
}

export function isProviderDeclarationKind(value: unknown): boolean {
  return value === "type"
    || value === "value"
    || value === "namespace"
    || value === "function"
    || value === "class"
    || value === "interface"
    || value === "enum";
}

export function isProviderMemberKind(value: unknown): boolean {
  return value === "method"
    || value === "constructor"
    || value === "property"
    || value === "field"
    || value === "indexer";
}

export function isValidProviderTypeFamilyShape(
  reads: ProviderModelReadContext,
  value: unknown,
  path: string,
  depth: number,
): boolean {
  if (value === undefined) {
    return true;
  }
  return isProviderModelRecord(value)
    && reserveProviderModelPhysicalNode(reads, value, path, depth)
    && captureExactProviderModelRecord(reads, value, providerModelShapeFields.typeFamily, path, depth)
    && typeof readProviderModelField(reads, value, "exportName") === "string"
    && typeof readProviderModelField(reads, value, "typeArgumentCount") === "number";
}

export function readProviderModelField<T extends object, K extends keyof T & ProviderModelFieldName>(
  reads: ProviderModelReadContext,
  record: T,
  fieldName: K,
): T[K] {
  const fields = reads.fields.get(record);
  if (fields === undefined) {
    throw new Error("Provider model field was read before its exact record shape was captured.");
  }
  let value = fields.get(fieldName) as T[K] | typeof providerModelReadFailure;
  let chargedFields = reads.chargedScalarFields.get(record);
  if (chargedFields === undefined) {
    chargedFields = new Set();
    reads.chargedScalarFields.set(record, chargedFields);
  }
  if (!chargedFields.has(fieldName)) {
    chargedFields.add(fieldName);
    if (typeof value === "string" && !reserveProviderModelScalarCodeUnits(
      reads,
      value.length,
      `${reads.currentPath}.${String(fieldName)}`,
      reads.currentDepth + 1,
    )) {
      value = providerModelReadFailure;
      fields.set(fieldName, value);
    }
  }
  if (typeof value === "string") {
    recordProviderModelSemanticScalarField(reads, record, fieldName, value.length);
  }
  return value as T[K];
}

function recordProviderModelSemanticScalarField(
  reads: ProviderModelReadContext,
  record: object,
  fieldName: ProviderModelFieldName,
  codeUnits: number,
): void {
  const semanticNode = reads.currentSemanticNode;
  const semanticNodeKind = reads.currentSemanticNodeKind;
  if (semanticNode === undefined || semanticNodeKind === undefined) {
    return;
  }
  let usageByKind = reads.semanticScalarUsage.get(semanticNode);
  if (usageByKind === undefined) {
    usageByKind = new Map();
    reads.semanticScalarUsage.set(semanticNode, usageByKind);
  }
  let usage = usageByKind.get(semanticNodeKind);
  if (usage === undefined) {
    usage = { fieldsByRecord: new WeakMap(), totalCodeUnits: 0 };
    usageByKind.set(semanticNodeKind, usage);
  }
  let fields = usage.fieldsByRecord.get(record);
  if (fields === undefined) {
    fields = new Set();
    usage.fieldsByRecord.set(record, fields);
  }
  if (!fields.has(fieldName)) {
    fields.add(fieldName);
    usage.totalCodeUnits += codeUnits;
  }
}

export function getProviderModelDirectSemanticScalarCodeUnits(
  reads: ProviderModelReadContext,
  frame: ProviderModelGraphFrame,
): number {
  return reads.semanticScalarUsage.get(frame.value as object)?.get(frame.kind)?.totalCodeUnits ?? 0;
}

export function snapshotProviderModelEvidence(
  reads: ProviderModelReadContext,
  value: unknown,
  path: string,
  depth: number,
): boolean {
  if (reads.evidenceCaptured) {
    return true;
  }
  const snapshot = snapshotProviderEvidenceArray(value, path);
  if (snapshot.kind === "invalid") {
    setProviderModelReadFailure(reads, {
      kind: "invalid",
      reason: snapshot.reason,
      path: snapshot.path,
      ...(snapshot.firstPath === undefined ? {} : { firstPath: snapshot.firstPath }),
      depth: snapshot.depth ?? depth,
      ...(snapshot.limit === undefined ? {} : { limit: snapshot.limit }),
    });
    return false;
  }
  if (!reserveProviderModelPhysicalEntries(reads, snapshot.physicalNodeAndCollectionEntryCount, path, depth)
    || !reserveProviderModelScalarCodeUnits(reads, snapshot.scalarCodeUnits, path, depth, true)) {
    return false;
  }
  reads.evidenceCaptured = true;
  reads.evidenceSnapshot = snapshot.value;
  return true;
}
