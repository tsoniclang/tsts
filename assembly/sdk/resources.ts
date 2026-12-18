import { sameLocation, type Location } from "@tsonic/typescript-runtime";
import { fromHostString } from "@gotots/gostdlib/internal/portable/utf8/codec.js";
import { Node } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";
import { IsComputedPropertyName, IsForOfStatement, IsVariableDeclaration, IsVariableDeclarationList } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast_generated.js";
import { NodeFlagsAwaitUsing, NodeFlagsBlockScoped, NodeFlagsUsing } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/nodeflags.js";
import { Checker } from "../modules/github.com/microsoft/!type!script/tsc/internal/checker/checker.js";
import { Type, TypeFlagsAny, TypeFlagsNull, TypeFlagsUndefined, TypeFlagsUniqueESSymbol } from "../modules/github.com/microsoft/!type!script/tsc/internal/checker/types.js";
import { getPropertyNameFromType } from "../modules/github.com/microsoft/!type!script/tsc/internal/checker/utilities.js";
import { collect } from "./references.js";
import { primaryDeclaration, type CheckerScope } from "./type-shape.js";
import type {
  ResolvedSourceDisposalAlternative, ResolvedSourceResourceManagementInfo,
  ResolvedSourceWellKnownSymbolInfo, ResolvedWellKnownSymbolKind, TypeCheckerQueries,
} from "./api.js";

const wellKnownSymbolProperties: readonly (readonly [
  ResolvedWellKnownSymbolKind,
  string,
])[] = Object.freeze([
  ["has-instance", "hasInstance"],
  ["is-concat-spreadable", "isConcatSpreadable"],
  ["iterator", "iterator"],
  ["async-iterator", "asyncIterator"],
  ["match", "match"],
  ["match-all", "matchAll"],
  ["replace", "replace"],
  ["search", "search"],
  ["species", "species"],
  ["split", "split"],
  ["to-primitive", "toPrimitive"],
  ["to-string-tag", "toStringTag"],
  ["unscopables", "unscopables"],
  ["dispose", "dispose"],
  ["async-dispose", "asyncDispose"],
]);

export function resourceReader(
  checker: { value: Checker }, owners: CheckerScope, iteration: TypeCheckerQueries["getResolvedIterationInfo"],
) {
  const { nodes, types, symbols } = owners;
  function globalProperty(name: string) {
    const ctor = checker.value.getGlobalESSymbolConstructorSymbolOrNil?.();
    const owner = ctor && Checker.GetTypeOfSymbol(checker, ctor);
    const symbol = owner && Checker.GetPropertyOfType(checker, owner, fromHostString(name));
    const type = symbol && Checker.GetTypeOfSymbol(checker, symbol);
    if (!symbol || !type || !(Type.Flags(type) & TypeFlagsUniqueESSymbol)) return undefined;
    return { symbol, type };
  }

  function wellKnown(node: Location<Node>): ResolvedSourceWellKnownSymbolInfo | undefined {
    const expression = IsComputedPropertyName(node) ? Node.Expression(node) : node;
    const type = expression && Checker.GetTypeAtLocation(checker, expression);
    if (!expression || !type || !(Type.Flags(type) & TypeFlagsUniqueESSymbol)) return undefined;
    for (const [kind, name] of wellKnownSymbolProperties) {
      const global = globalProperty(name);
      if (!global || !sameLocation(global.type, type)) continue;
      const source = Checker.getResolvedSymbolOrNil(checker, expression);
      const declaration = source && primaryDeclaration(source);
      const selected = primaryDeclaration(global.symbol);
      return Object.freeze({
        kind, expression: nodes.publish(expression), type: types.publish(type),
        wellKnownSymbol: symbols.publish(global.symbol),
        ...(selected && { wellKnownDeclaration: nodes.publish(selected) }),
        ...(source && { sourceSymbol: symbols.publish(source) }),
        ...(declaration && { sourceDeclaration: nodes.publish(declaration) }),
      });
    }
    return undefined;
  }

  function disposer(type: Location<Type>, kind: "async" | "sync"): ResolvedSourceDisposalAlternative | undefined {
    const key = globalProperty(kind === "async" ? "asyncDispose" : "dispose");
    const symbol = key && Checker.GetPropertyOfType(checker, type, getPropertyNameFromType(key.type));
    const selected = symbol && Checker.GetTypeOfSymbol(checker, symbol);
    if (!symbol || !selected) return undefined;
    const declaration = primaryDeclaration(symbol);
    return Object.freeze({
      sourceType: types.publish(type), kind, selectedSymbol: symbols.publish(symbol),
      ...(declaration && { selectedDeclaration: nodes.publish(declaration) }),
      selectedType: types.publish(selected),
    });
  }

  function acquire(declaration: Location<Node>) {
    const expression = Node.Initializer(declaration);
    if (expression) {
      const initial = Checker.checkExpressionCached(checker, expression);
      const type = initial && Checker.widenTypeForVariableLikeDeclaration(checker, initial, declaration, false);
      if (!type || !initial) return undefined;
      return {
        type, acquisition: Object.freeze({
          kind: "initializer", expression: nodes.publish(expression), sourceType: types.publish(initial),
        }),
      };
    }
    const list = declaration.value.Parent;
    const loop = list?.value.Parent;
    if (!list || !IsVariableDeclarationList(list) || !loop || !IsForOfStatement(loop)) return undefined;
    const statement = nodes.publish(loop);
    const selection = iteration(statement);
    if (!selection) return undefined;
    const sourceType = selection.sourceElementType;
    return { type: types.require(sourceType), acquisition: Object.freeze({ kind: "iteration", statement, sourceType }) };
  }

  function resource(declaration: Location<Node>): ResolvedSourceResourceManagementInfo | undefined {
    if (!IsVariableDeclaration(declaration)) return undefined;
    const flags = Checker.getCombinedNodeFlagsCached(checker, declaration) & NodeFlagsBlockScoped;
    if (flags !== NodeFlagsUsing && flags !== NodeFlagsAwaitUsing) return undefined;
    const acquired = acquire(declaration);
    if (!acquired) return undefined;
    const { type, acquisition } = acquired;
    const sourceResourceType = types.publish(type);
    const async = flags === NodeFlagsAwaitUsing;
    const base: Omit<ResolvedSourceResourceManagementInfo, "disposal"> = {
      declaration: nodes.publish(declaration), declarationKind: async ? "await using" : "using",
      sourceResourceType, acquisition, acceptsNullish: true,
    };
    if (Type.Flags(type) & TypeFlagsAny) {
      return Object.freeze({ ...base, disposal: Object.freeze({ kind: "untyped-dynamic", sourceType: sourceResourceType }) });
    }
    const alternatives: ResolvedSourceDisposalAlternative[] = [];
    for (const member of Type.IsUnion(type) ? collect(Type.Types(type)) : [type]) {
      if (Type.Flags(member) & (TypeFlagsNull | TypeFlagsUndefined)) continue;
      const selected = (async ? disposer(member, "async") : undefined) ?? disposer(member, "sync");
      if (!selected) return undefined;
      alternatives.push(selected);
    }
    return Object.freeze({ ...base, disposal: Object.freeze({ kind: "selected", alternatives: Object.freeze(alternatives) }) });
  }
  return { resource, wellKnown };
}
