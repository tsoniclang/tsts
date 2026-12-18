import {
  type ProviderDeclarationModelGraphValidation, type ProviderModelReadContext, type ProviderModelGraphNodeKind,
  type ProviderModelGraphFrame, type ProviderModelSnapshotContext, type ProviderDeclarationModelGraphMetrics,
} from "./model-fields.js";
import {
  completeProviderModelArrayTraversal, isProviderModelRecord, reserveProviderModelPhysicalNode,
} from "./model-read.js";
import {
  providerDeclarationModelLimits,
} from "./provider-limits.js";
import {
  pushProviderModelGraphChildren,
} from "./model-edges.js";
import {
  validateProviderModelGraphComplexity,
} from "./model-cost.js";
import {
  snapshotProviderDeclarationModel,
} from "./model-snapshot.js";
import {
  type ProviderDeclarationModel,
} from "./declarations.js";

export function validateProviderDeclarationModelGraph(value: unknown): ProviderDeclarationModelGraphValidation {
  const reads: ProviderModelReadContext = {
    fields: new WeakMap(),
    fieldNames: new WeakMap(),
    chargedScalarFields: new WeakMap(),
    arrays: new WeakMap(),
    arrayTraversal: new WeakMap(),
    physicalNodes: new WeakSet(),
    semanticScalarUsage: new WeakMap(),
    evidenceCaptured: false,
    evidenceSnapshot: undefined,
    physicalNodeAndArrayEntryCount: 0,
    totalScalarCodeUnitCount: 0,
    traversalMode: "physical",
    currentSemanticNode: undefined,
    currentSemanticNodeKind: undefined,
    currentPath: "$",
    currentDepth: 1,
    failure: undefined,
  };
  const active = new WeakMap<object, string>();
  const complete = new WeakMap<object, Set<ProviderModelGraphNodeKind>>();
  const stack: ProviderModelGraphFrame[] = [{ kind: "model", value, depth: 1, path: "$" }];
  while (stack.length > 0) {
    const frame = stack.pop()!;
    if (frame.arrayExit === true) {
      completeProviderModelArrayTraversal(reads, frame);
      continue;
    }
    if (!isProviderModelRecord(frame.value)) {
      return { kind: "invalid", reason: "shape", path: frame.path, depth: frame.depth };
    }
    if (frame.exit === true) {
      active.delete(frame.value);
      const completedKinds = complete.get(frame.value) ?? new Set();
      completedKinds.add(frame.kind);
      complete.set(frame.value, completedKinds);
      continue;
    }
    const firstPath = active.get(frame.value);
    if (firstPath !== undefined) {
      return { kind: "invalid", reason: "cycle", path: frame.path, firstPath, depth: frame.depth };
    }
    if (frame.depth > providerDeclarationModelLimits.maxNestingDepth) {
      return {
        kind: "invalid",
        reason: "depth",
        path: frame.path,
        depth: frame.depth,
        limit: providerDeclarationModelLimits.maxNestingDepth,
      };
    }
    if (complete.get(frame.value)?.has(frame.kind) === true) {
      continue;
    }
    if (!reserveProviderModelPhysicalNode(reads, frame.value, frame.path, frame.depth)) {
      return reads.failure!;
    }
    active.set(frame.value, frame.path);
    stack.push({ ...frame, exit: true });
    reads.currentPath = frame.path;
    reads.currentDepth = frame.depth;
    reads.currentSemanticNode = frame.value;
    reads.currentSemanticNodeKind = frame.kind;
    const pushed = pushProviderModelGraphChildren(reads, stack, frame);
    reads.currentSemanticNode = undefined;
    reads.currentSemanticNodeKind = undefined;
    if (!pushed) {
      return reads.failure ?? { kind: "invalid", reason: "shape", path: frame.path, depth: frame.depth };
    }
  }

  const root: ProviderModelGraphFrame = { kind: "model", value, depth: 1, path: "$" };
  const complexityValidation = validateProviderModelGraphComplexity(reads, root);
  if (complexityValidation.kind === "invalid") {
    return complexityValidation;
  }

  const snapshotContext: ProviderModelSnapshotContext = {
    reads,
    nodes: new WeakMap(),
    arrays: new WeakMap(),
    propertyNames: new WeakMap(),
    typeFamilies: new WeakMap(),
  };
  const model = snapshotProviderDeclarationModel(snapshotContext, value as ProviderDeclarationModel);
  const metrics: ProviderDeclarationModelGraphMetrics = Object.freeze({
    physicalNodeAndArrayEntryCount: reads.physicalNodeAndArrayEntryCount,
    physicalScalarCodeUnitCount: reads.totalScalarCodeUnitCount,
    expandedSemanticNodeAndArrayEntryCount: complexityValidation.expandedSemanticNodeAndArrayEntryCount,
    expandedSemanticScalarCodeUnitCount: complexityValidation.expandedSemanticScalarCodeUnitCount,
  });
  return {
    kind: "valid",
    model,
    metrics,
  };
}
