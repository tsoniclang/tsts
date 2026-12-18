import type { Node, Symbol, Type } from "./api.js";

export type ResolvedSourceObjectLiteralElementKind =
  | "property"
  | "shorthand"
  | "method"
  | "get"
  | "set";

export interface ResolvedSourceObjectLiteralElementInfo {
  readonly objectLiteral: Node;
  readonly element: Node;
  readonly elementKind: ResolvedSourceObjectLiteralElementKind;
  readonly objectLiteralType: Type;
  readonly contextualType?: Type;
  readonly sourceElementSymbol?: Symbol;
  readonly sourceElementType: Type;
  readonly sourceSelectedSymbol?: Symbol;
  readonly sourceSelectedDeclaration?: Node;
  readonly sourceSelectedDeclarations: readonly Node[];
  readonly sourceSelectedType: Type;
}

export interface ResolvedSourceStorageInfo {
  readonly expression: Node;
  readonly storageExpression: Node;
  readonly type: Type;
  readonly symbol?: Symbol;
  readonly declaration?: Node;
  readonly writable: boolean;
}

export interface ResolvedSourceCallableCompletionInfo {
  readonly declaration: Node;
  readonly canFallThrough: boolean;
}

export interface ResolvedSourceGeneratorInfo {
  readonly declaration: Node;
  readonly generatorKind: "sync" | "async";
  readonly sourceReturnType: Type;
  readonly iterationTypes: ResolvedSourceIterationTypes;
}

export interface ResolvedSourceIterationTypes {
  readonly yieldType: Type;
  readonly returnType: Type;
  readonly nextType: Type;
}

export interface ResolvedSourceYieldInfo {
  readonly yieldExpression: Node;
  readonly generator: ResolvedSourceGeneratorInfo;
  readonly yieldKind: "value" | "delegate";
  readonly operand?: {
    readonly expression: Node;
    readonly type: Type;
  };
  readonly sourceYieldType: Type;
  readonly sourceResumeType: Type;
  readonly delegation?: {
    readonly kind:
      | ForOfIterationMechanism["kind"]
      | ForAwaitOfIterationMechanism["kind"];
    readonly sourceIterableType: Type;
    readonly iterationTypes: ResolvedSourceIterationTypes;
    readonly mechanism:
      | ForOfIterationMechanism
      | ForAwaitOfIterationMechanism;
  };
}

export type ResolvedWellKnownSymbolKind =
  | "has-instance"
  | "is-concat-spreadable"
  | "iterator"
  | "async-iterator"
  | "match"
  | "match-all"
  | "replace"
  | "search"
  | "species"
  | "split"
  | "to-primitive"
  | "to-string-tag"
  | "unscopables"
  | "dispose"
  | "async-dispose";

export interface ResolvedSourceWellKnownSymbolInfo {
  readonly kind: ResolvedWellKnownSymbolKind;
  readonly expression: Node;
  readonly sourceSymbol?: Symbol;
  readonly sourceDeclaration?: Node;
  readonly wellKnownSymbol: Symbol;
  readonly wellKnownDeclaration?: Node;
  readonly type: Type;
}

export interface ResolvedSourceDisposalAlternative {
  readonly sourceType: Type;
  readonly kind: "sync" | "async";
  readonly selectedSymbol: Symbol;
  readonly selectedDeclaration?: Node;
  readonly selectedType: Type;
}

export interface ResolvedSourceResourceManagementInfo {
  readonly declaration: Node;
  readonly declarationKind: "using" | "await using";
  readonly acquisition:
    | {
        readonly kind: "initializer";
        readonly expression: Node;
        readonly sourceType: Type;
      }
    | {
        readonly kind: "iteration";
        readonly statement: Node;
        readonly sourceType: Type;
      };
  readonly sourceResourceType: Type;
  readonly acceptsNullish: true;
  readonly disposal:
    | {
        readonly kind: "selected";
        readonly alternatives: readonly ResolvedSourceDisposalAlternative[];
      }
    | {
        readonly kind: "untyped-dynamic";
        readonly sourceType: Type;
      };
}

interface IterationProtocolBase {
  readonly sourceIterableType: Type;
  readonly iterationTypes: ResolvedSourceIterationTypes;
}

export type IterationProtocol =
  | IterationProtocolBase & {
      readonly resolutionKind: "known-iterable-instantiation";
      readonly iterableTargetType: Type;
      readonly iterableSymbol: Symbol | undefined;
      readonly iterableValueDeclaration: Node | undefined;
      readonly iterableDeclarations: readonly Node[];
      readonly iteratorMethodSymbol?: never;
      readonly iteratorMethodValueDeclaration?: never;
      readonly iteratorMethodDeclarations?: never;
      readonly iteratorMethodType?: never;
      readonly iteratorType?: never;
    }
  | IterationProtocolBase & {
      readonly resolutionKind: "selected-iterator-member";
      readonly iteratorMethodSymbol: Symbol;
      readonly iteratorMethodValueDeclaration: Node | undefined;
      readonly iteratorMethodDeclarations: readonly Node[];
      readonly iteratorMethodType: Type;
      readonly iteratorType: Type;
      readonly iterableTargetType?: never;
      readonly iterableSymbol?: never;
      readonly iterableValueDeclaration?: never;
      readonly iterableDeclarations?: never;
    };

export type ForOfAtomicIterationMechanism =
  | {
      readonly kind: "synchronous-iterator-protocol";
      readonly sourceIterableType: Type;
      readonly protocol: IterationProtocol;
    }
  | {
      readonly kind: "array-like-index";
      readonly sourceIterableType: Type;
      readonly selectedIndexType: Type;
    }
  | {
      readonly kind: "string-code-unit-index";
      readonly sourceIterableType: Type;
    }
  | {
      readonly kind: "untyped-dynamic-iteration";
      readonly sourceIterableType: Type;
    };

export type ForAwaitOfAtomicIterationMechanism =
  | {
      readonly kind: "asynchronous-iterator-protocol";
      readonly sourceIterableType: Type;
      readonly protocol: IterationProtocol;
    }
  | {
      readonly kind: "synchronous-iterator-adapted-to-async";
      readonly sourceIterableType: Type;
      readonly protocol: IterationProtocol;
    }
  | {
      readonly kind: "array-like-index-adapted-to-async";
      readonly sourceIterableType: Type;
      readonly selectedIndexType: Type;
    }
  | {
      readonly kind: "string-code-unit-index-adapted-to-async";
      readonly sourceIterableType: Type;
    }
  | {
      readonly kind: "untyped-dynamic-iteration";
      readonly sourceIterableType: Type;
    };

export type ForOfIterationMechanism =
  | ForOfAtomicIterationMechanism
  | {
      readonly kind: "union";
      readonly alternatives: readonly [ForOfAtomicIterationMechanism, ...ForOfAtomicIterationMechanism[]];
    };

export type ForAwaitOfIterationMechanism =
  | ForAwaitOfAtomicIterationMechanism
  | {
      readonly kind: "union";
      readonly alternatives: readonly [ForAwaitOfAtomicIterationMechanism, ...ForAwaitOfAtomicIterationMechanism[]];
    };

export type ResolvedSourceIterationInfo =
  | {
      readonly iterationKind: "for-in";
      readonly sourceIterableType: Type;
      readonly sourceElementType: Type;
      readonly mechanism: {
        readonly kind: "property-key-enumeration";
      };
    }
  | {
      readonly iterationKind: "for-of";
      readonly sourceIterableType: Type;
      readonly sourceElementType: Type;
      readonly mechanism: ForOfIterationMechanism;
    }
  | {
      readonly iterationKind: "for-await-of";
      readonly sourceIterableType: Type;
      readonly sourceElementType: Type;
      readonly mechanism: ForAwaitOfIterationMechanism;
    };
