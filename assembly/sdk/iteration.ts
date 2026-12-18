import { RuntimeSlice } from "@gotots/runtime/slice.js";
import { sameLocation, type Location } from "@tsonic/typescript-runtime";
import { Node } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";
import { IsForInStatement, IsForOfStatement, IsVariableDeclarationList } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast_generated.js";
import { Symbol as CompilerSymbol } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/symbol.js";
import {
  Checker, IterationTypes, IterationUseAllowsAsyncIterablesFlag, IterationUseForOf, IterationUseForAwaitOf,
  IterationUseAsyncGeneratorReturnType, type IterationUse, UnionReductionSubtype,
} from "../modules/github.com/microsoft/!type!script/tsc/internal/checker/checker.js";
import { Type, SignatureKindCall, TypeFlagsAny, TypeFlagsStringLike } from "../modules/github.com/microsoft/!type!script/tsc/internal/checker/types.js";
import type {
  IterationProtocol, ForAwaitOfAtomicIterationMechanism, ForOfAtomicIterationMechanism,
  ResolvedSourceIterationInfo, ResolvedSourceIterationTypes,
} from "./flow-api.js";
import { collect } from "./references.js";
import type { CheckerScope } from "./type-shape.js";

type Input = Location<Type>;
type Atomic = ForOfAtomicIterationMechanism | ForAwaitOfAtomicIterationMechanism;

export function publishIteration({ types }: CheckerScope, value: IterationTypes): ResolvedSourceIterationTypes | undefined {
  const { yieldType, returnType, nextType } = value;
  if (!yieldType || !returnType || !nextType) return undefined;
  return Object.freeze({
    yieldType: types.publish(yieldType), returnType: types.publish(returnType), nextType: types.publish(nextType),
  });
}

function combine<Arm extends Atomic>(alternatives: Arm[]) {
  const [first, ...others] = alternatives;
  if (!first) return undefined;
  if (!others.length) return first;
  const items: [Arm, ...Arm[]] = [first, ...others];
  return Object.freeze({ kind: "union", alternatives: Object.freeze(items) });
}

function synchronous(item: Atomic): item is ForOfAtomicIterationMechanism {
  return item.kind === "synchronous-iterator-protocol" || item.kind === "array-like-index"
    || item.kind === "string-code-unit-index" || item.kind === "untyped-dynamic-iteration";
}

function asynchronous(item: Atomic): item is ForAwaitOfAtomicIterationMechanism {
  return item.kind === "asynchronous-iterator-protocol" || item.kind === "synchronous-iterator-adapted-to-async"
    || item.kind === "array-like-index-adapted-to-async" || item.kind === "string-code-unit-index-adapted-to-async"
    || item.kind === "untyped-dynamic-iteration";
}

export function iterationReader(checker: { value: Checker }, owners: CheckerScope) {
  const { nodes, types, symbols } = owners;
  function selected(input: Input, async: boolean, iterationTypes: ResolvedSourceIterationTypes): IterationProtocol | undefined {
    const resolver = async ? checker.value.asyncIterationTypesResolver : checker.value.syncIterationTypesResolver;
    if (!resolver) return undefined;
    const sourceIterableType = types.publish(input);
    if (IterationTypes.hasTypes(Checker.getIterationTypesOfIterableFast(checker, input, resolver))) {
      const target = Type.Target(input);
      if (!target) return undefined;
      const symbol = Type.Symbol(target);
      const declaration = symbol && CompilerSymbol.ValueDeclaration(symbol);
      return Object.freeze({
        resolutionKind: "known-iterable-instantiation", sourceIterableType, iterationTypes,
        iterableTargetType: types.publish(target), iterableSymbol: symbol && symbols.publish(symbol),
        iterableValueDeclaration: declaration && nodes.publish(declaration),
        iterableDeclarations: Object.freeze(symbol ? collect(CompilerSymbol.Declarations(symbol)).map(nodes.publish) : []),
      });
    }
    const name = Checker.getPropertyNameForKnownSymbolName(checker, resolver.value.iteratorSymbolName);
    const method = Checker.GetPropertyOfType(checker, input, name);
    const methodType = method && Checker.GetTypeOfSymbol(checker, method);
    if (!method || !methodType) return undefined;
    const returns: Input[] = [];
    for (const signature of collect(Checker.GetSignaturesOfType(checker, methodType, SignatureKindCall))) {
      if (Number(Checker.getMinArgumentCount(checker, signature)) !== 0) continue;
      const result = Checker.GetReturnTypeOfSignature(checker, signature);
      if (!result) return undefined;
      returns.push(result);
    }
    if (!returns.length) return undefined;
    const iterator = Checker.getIntersectionType(checker, RuntimeSlice.literal<Input | undefined>(returns));
    if (!iterator) return undefined;
    const declaration = CompilerSymbol.ValueDeclaration(method);
    return Object.freeze({
      resolutionKind: "selected-iterator-member", sourceIterableType, iterationTypes,
      iteratorMethodSymbol: symbols.publish(method),
      iteratorMethodValueDeclaration: declaration && nodes.publish(declaration),
      iteratorMethodDeclarations: Object.freeze(collect(CompilerSymbol.Declarations(method)).map(nodes.publish)),
      iteratorMethodType: types.publish(methodType), iteratorType: types.publish(iterator),
    });
  }

  function protocolAlternatives(input: Input, use: IterationUse) {
    const async = !!(use & IterationUseAllowsAsyncIterablesFlag);
    const members = Type.IsUnion(input) ? collect(Type.Types(input)) : [input];
    if (members.length > 4096) return undefined;
    const alternatives: Atomic[] = [];
    for (const member of members) {
      const sourceIterableType = types.publish(member);
      if (Type.Flags(member) & TypeFlagsAny) {
        alternatives.push(Object.freeze({ kind: "untyped-dynamic-iteration", sourceIterableType }));
        continue;
      }
      const result = publishIteration(owners, Checker.getIterationTypesOfIterable(checker, member, use, undefined));
      if (!result) return undefined;
      const direct = async && IterationTypes.hasTypes(
        Checker.getIterationTypesOfIterable(checker, member, IterationUseAsyncGeneratorReturnType, undefined));
      const protocol = selected(member, direct, result);
      if (!protocol) return undefined;
      if (direct) alternatives.push(Object.freeze({ kind: "asynchronous-iterator-protocol", sourceIterableType, protocol }));
      else if (async) alternatives.push(Object.freeze({ kind: "synchronous-iterator-adapted-to-async", sourceIterableType, protocol }));
      else alternatives.push(Object.freeze({ kind: "synchronous-iterator-protocol", sourceIterableType, protocol }));
    }
    return alternatives;
  }

  function protocol(source: Input, use: IterationUse) {
    const input = Checker.getReducedType(checker, source);
    if (!input) return undefined;
    const iterationTypes = publishIteration(owners, Checker.getIterationTypesOfIterable(checker, input, use, undefined));
    if (!iterationTypes) return undefined;
    const alternatives = protocolAlternatives(input, use);
    if (!alternatives) return undefined;
    const result = use & IterationUseAllowsAsyncIterablesFlag
      ? alternatives.every(asynchronous) && combine(alternatives)
      : alternatives.every(synchronous) && combine(alternatives);
    return result ? { iterationTypes, mechanism: result } : undefined;
  }

  function indexed(input: Input, async: boolean): Atomic[] | undefined {
    const members = Type.IsUnion(input) ? collect(Type.Types(input)) : [input];
    const arrays = members.filter(member => !(Type.Flags(member) & TypeFlagsStringLike));
    const alternatives: Atomic[] = [];
    if (arrays.length) {
      const array = members.length === arrays.length ? input :
        Checker.getUnionTypeEx(checker, RuntimeSlice.literal<Input | undefined>(arrays), UnionReductionSubtype, undefined, undefined);
      if (!array || !Checker.isArrayLikeType(checker, array)) return undefined;
      const selected = Checker.getIndexTypeOfType(checker, array, checker.value.numberType);
      if (!selected) return undefined;
      const selection = { sourceIterableType: types.publish(array), selectedIndexType: types.publish(selected) };
      if (async) alternatives.push(Object.freeze({ kind: "array-like-index-adapted-to-async", ...selection }));
      else alternatives.push(Object.freeze({ kind: "array-like-index", ...selection }));
    }
    if (members.length !== arrays.length) {
      const strings = members.filter(member => Type.Flags(member) & TypeFlagsStringLike);
      const string = Checker.getUnionTypeEx(checker, RuntimeSlice.literal<Input | undefined>(strings), UnionReductionSubtype, undefined, undefined);
      if (!string) return undefined;
      const sourceIterableType = types.publish(string);
      if (async) alternatives.push(Object.freeze({ kind: "string-code-unit-index-adapted-to-async", sourceIterableType }));
      else alternatives.push(Object.freeze({ kind: "string-code-unit-index", sourceIterableType }));
    }
    return alternatives;
  }

  function iteration(node: Location<Node>): ResolvedSourceIterationInfo | undefined {
    if (!IsForOfStatement(node) && !IsForInStatement(node)) return undefined;
    const data = Node.AsForInOrOfStatement(node);
    if (!data?.Expression) return undefined;
    if (IsForInStatement(node)) {
      const source = Checker.getNonNullableTypeIfNeeded(checker, Checker.checkExpression(checker, data.Expression));
      if (!source) return undefined;
      let element: Input | undefined;
      if (data.Initializer && IsVariableDeclarationList(data.Initializer)) {
        const declaration = Node.AsVariableDeclarationList(data.Initializer)?.value.Declarations?.value.Nodes.get(0);
        const symbol = declaration && Checker.GetSymbolOfDeclaration(checker, declaration);
        element = symbol && Checker.GetTypeOfSymbol(checker, symbol);
      } else element = Checker.getIndexTypeOrString(checker, source);
      return element && Object.freeze({
        iterationKind: "for-in", sourceIterableType: types.publish(source), sourceElementType: types.publish(element),
        mechanism: Object.freeze({ kind: "property-key-enumeration" }),
      });
    }
    const source = Checker.checkNonNullExpression(checker, data.Expression);
    if (!source) return undefined;
    const async = !!data.AwaitModifier;
    const use = async ? IterationUseForAwaitOf : IterationUseForOf;
    const element = Checker.getIteratedTypeOrElementType(checker, use, source, checker.value.undefinedType, undefined, false);
    const input = Checker.getReducedType(checker, source);
    if (!element || !input) return undefined;
    const global = checker.value.getGlobalIterableType?.();
    const iterable = !!global && !sameLocation(global, checker.value.emptyGenericType);
    const protocolSelected = (async || iterable)
      && IterationTypes.hasTypes(Checker.getIterationTypesOfIterable(checker, input, use, undefined));
    const rows = protocolSelected ? protocolAlternatives(input, use) : indexed(source, async);
    if (!rows) return undefined;
    const header = { sourceIterableType: types.publish(source), sourceElementType: types.publish(element) };
    if (async) {
      if (!rows.every(asynchronous)) return undefined;
      const mechanism = combine(rows);
      return mechanism && Object.freeze({ ...header, iterationKind: "for-await-of", mechanism });
    }
    if (!rows.every(synchronous)) return undefined;
    const mechanism = combine(rows);
    return mechanism && Object.freeze({ ...header, iterationKind: "for-of", mechanism });
  }
  return { iteration, protocol };
}
