import {
  type ProviderModelReadContext, type ProviderModelGraphNodeKind, type ProviderModelGraphFrame,
  type InvalidProviderDeclarationModelGraphValidation,
} from "./model-fields.js";
import {
  getProviderModelDirectSemanticScalarCodeUnits,
} from "./model-read.js";
import {
  providerDeclarationModelLimits,
} from "./provider-limits.js";
import {
  pushProviderModelGraphChildren,
} from "./model-edges.js";

interface ProviderModelGraphComplexity {
  readonly expandedNodeCount: number;
  readonly expandedScalarCodeUnitCount: number;
  readonly maximumRelativeDepth: number;
}

interface ProviderModelGraphComplexityContext {
  readonly reads: ProviderModelReadContext;
  readonly nodeComplexity: WeakMap<object, Map<ProviderModelGraphNodeKind, ProviderModelGraphComplexity>>;
  readonly arrayComplexity: WeakMap<object, Map<ProviderModelGraphNodeKind, ProviderModelGraphComplexity>>;
}

interface ProviderModelGraphComplexityTraversalFrame {
  readonly graph: ProviderModelGraphFrame;
  children: readonly ProviderModelGraphFrame[] | undefined;
  nextChildIndex: number;
  expandedNodeCount: number;
  expandedScalarCodeUnitCount: number;
  maximumRelativeDepth: number;
}

type ProviderModelGraphComplexityValidation =
  | InvalidProviderDeclarationModelGraphValidation
  | {
    readonly kind: "valid";
    readonly expandedSemanticNodeAndArrayEntryCount: number;
    readonly expandedSemanticScalarCodeUnitCount: number;
  };

export function validateProviderModelGraphComplexity(
  reads: ProviderModelReadContext,
  root: ProviderModelGraphFrame,
): ProviderModelGraphComplexityValidation {
  const context: ProviderModelGraphComplexityContext = {
    reads,
    nodeComplexity: new WeakMap(),
    arrayComplexity: new WeakMap(),
  };
  const stack: ProviderModelGraphComplexityTraversalFrame[] = [{
    graph: root,
    children: undefined,
    nextChildIndex: 0,
    expandedNodeCount: 1,
    expandedScalarCodeUnitCount: getProviderModelDirectSemanticScalarCodeUnits(reads, root),
    maximumRelativeDepth: 0,
  }];
  while (stack.length > 0) {
    const traversal = stack[stack.length - 1]!;
    const cachedTraversalComplexity = getProviderModelGraphComplexity(context, traversal.graph);
    if (cachedTraversalComplexity !== undefined) {
      stack.pop();
      continue;
    }
    if (traversal.children === undefined) {
      traversal.children = getProviderModelGraphChildren(reads, traversal.graph);
      if (traversal.children === undefined) {
        return reads.failure ?? {
          kind: "invalid",
          reason: "shape",
          path: traversal.graph.path,
          depth: traversal.graph.depth,
        };
      }
    }
    if (traversal.nextChildIndex < traversal.children.length) {
      const child = traversal.children[traversal.nextChildIndex]!;
      const childComplexity = getProviderModelGraphComplexity(context, child);
      if (childComplexity === undefined) {
        stack.push({
          graph: child,
          children: undefined,
          nextChildIndex: 0,
          expandedNodeCount: child.complexityArray === true ? 0 : 1,
          expandedScalarCodeUnitCount: child.complexityArray === true
            ? 0
            : getProviderModelDirectSemanticScalarCodeUnits(reads, child),
          maximumRelativeDepth: 0,
        });
        continue;
      }
      traversal.nextChildIndex++;
      if (childComplexity.expandedNodeCount
        > providerDeclarationModelLimits.maxExpandedSemanticNodeAndArrayEntries - traversal.expandedNodeCount) {
        return {
          kind: "invalid",
          reason: "complexity",
          path: child.path,
          depth: child.depth,
          limit: providerDeclarationModelLimits.maxExpandedSemanticNodeAndArrayEntries,
        };
      }
      traversal.expandedNodeCount += childComplexity.expandedNodeCount;
      if (childComplexity.expandedScalarCodeUnitCount
        > providerDeclarationModelLimits.maxExpandedSemanticScalarCodeUnits
          - traversal.expandedScalarCodeUnitCount) {
        return {
          kind: "invalid",
          reason: "complexity",
          path: child.path,
          depth: child.depth,
          limit: providerDeclarationModelLimits.maxExpandedSemanticScalarCodeUnits,
        };
      }
      traversal.expandedScalarCodeUnitCount += childComplexity.expandedScalarCodeUnitCount;
      const childDepthIncrement = traversal.graph.complexityArray === true ? 0 : 1;
      traversal.maximumRelativeDepth = Math.max(
        traversal.maximumRelativeDepth,
        childComplexity.maximumRelativeDepth + childDepthIncrement,
      );
      const childMaximumDepth = child.depth + childComplexity.maximumRelativeDepth;
      if (childMaximumDepth > providerDeclarationModelLimits.maxNestingDepth) {
        return {
          kind: "invalid",
          reason: "depth",
          path: child.path,
          depth: childMaximumDepth,
          limit: providerDeclarationModelLimits.maxNestingDepth,
        };
      }
      continue;
    }
    setProviderModelGraphComplexity(context, traversal.graph, {
      expandedNodeCount: traversal.expandedNodeCount,
      expandedScalarCodeUnitCount: traversal.expandedScalarCodeUnitCount,
      maximumRelativeDepth: traversal.maximumRelativeDepth,
    });
    stack.pop();
  }

  const complexity = requireProviderModelGraphComplexity(context, root);
  return {
    kind: "valid",
    expandedSemanticNodeAndArrayEntryCount: complexity.expandedNodeCount,
    expandedSemanticScalarCodeUnitCount: complexity.expandedScalarCodeUnitCount,
  };
}

function getProviderModelGraphComplexity(
  context: ProviderModelGraphComplexityContext,
  frame: ProviderModelGraphFrame,
): ProviderModelGraphComplexity | undefined {
  const cache = frame.complexityArray === true ? context.arrayComplexity : context.nodeComplexity;
  return cache.get(frame.value as object)?.get(frame.kind);
}

function requireProviderModelGraphComplexity(
  context: ProviderModelGraphComplexityContext,
  frame: ProviderModelGraphFrame,
): ProviderModelGraphComplexity {
  const complexity = getProviderModelGraphComplexity(context, frame);
  if (complexity === undefined) {
    throw new Error("Provider model graph complexity analysis invariant failed.");
  }
  return complexity;
}

function setProviderModelGraphComplexity(
  context: ProviderModelGraphComplexityContext,
  frame: ProviderModelGraphFrame,
  complexity: ProviderModelGraphComplexity,
): void {
  const source = frame.value as object;
  const cache = frame.complexityArray === true ? context.arrayComplexity : context.nodeComplexity;
  let complexityByKind = cache.get(source);
  if (complexityByKind === undefined) {
    complexityByKind = new Map();
    cache.set(source, complexityByKind);
  }
  complexityByKind.set(frame.kind, complexity);
}

function getProviderModelGraphChildren(
  reads: ProviderModelReadContext,
  frame: ProviderModelGraphFrame,
): readonly ProviderModelGraphFrame[] | undefined {
  if (frame.complexityArray === true) {
    const captured = reads.arrays.get(frame.value as object);
    if (captured === undefined) {
      throw new Error("Provider model graph array complexity capture invariant failed.");
    }
    const children = new Array<ProviderModelGraphFrame>(captured.length);
    for (let index = 0; index < captured.length; index++) {
      children[index] = {
        kind: frame.kind,
        value: captured[index],
        depth: frame.depth,
        path: `${frame.path}[${index}]`,
      };
    }
    return children;
  }
  const stack: ProviderModelGraphFrame[] = [];
  const previousMode = reads.traversalMode;
  reads.traversalMode = "complexity";
  try {
    if (!pushProviderModelGraphChildren(reads, stack, frame)) {
      return undefined;
    }
  } finally {
    reads.traversalMode = previousMode;
  }
  const children: ProviderModelGraphFrame[] = [];
  while (stack.length > 0) {
    children.push(stack.pop()!);
  }
  return children;
}
