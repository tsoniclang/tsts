import { Node } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";
import { IsElementAccessExpression, IsGetAccessorDeclaration, IsPropertyAccessExpression,
  IsSetAccessorDeclaration } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast_generated.js";
import { IsOptionalChain, IsStringOrNumericLiteralLike } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/utilities.js";
import { Symbol as CompilerSymbol } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/symbol.js";
import { Checker, getNumberLiteralValue } from "../modules/github.com/microsoft/!type!script/tsc/internal/checker/checker.js";
import { IndexInfo, Type } from "../modules/github.com/microsoft/!type!script/tsc/internal/checker/types.js";
import {
  AssignmentKindCompound, AssignmentKindDefinite, AssignmentKindNone, getAssignmentTargetKind, isDeleteTarget,
} from "../modules/github.com/microsoft/!type!script/tsc/internal/checker/utilities.js";
import type { Location } from "@tsonic/typescript-runtime";
import { primaryDeclaration, type CheckerScope } from "./type-shape.js";
import { selectionQuery } from "./selection.js";
import type { NodeRef } from "./syntax.js";
import type {
  Acquisition, Node as PublicNode, ResolvedSourceElementAccessInfo, ResolvedSourcePropertyAccessInfo, SelectedReceiver,
} from "./api.js";

function accessMode(node: NodeRef) {
  if (isDeleteTarget(node)) return "delete";
  switch (getAssignmentTargetKind(node)) {
    case AssignmentKindDefinite: return "write";
    case AssignmentKindCompound: return "read-write";
    case AssignmentKindNone: return "read";
    default: throw new Error("Unknown assignment target kind");
  }
}

export function memberReader(
  checker: { value: Checker }, owners: CheckerScope, checked: boolean,
  resolveAlias: (symbol: Location<CompilerSymbol>) => Location<CompilerSymbol> | undefined,
) {
  const { nodes, types, symbols } = owners;
  function receiverAt(access: NodeRef): SelectedReceiver | undefined {
    const expression = Node.Expression(access);
    if (!expression) return undefined;
    const type = Checker.GetTypeAtLocation(checker, expression);
    const receiver = type && Checker.GetNonNullableType(checker, type);
    if (!receiver) return undefined;
    const symbol = Checker.GetSymbolAtLocation(checker, expression);
    const declaration = symbol && primaryDeclaration(symbol);
    const value = symbol && resolveAlias(symbol);
    const target = value && CompilerSymbol.ValueDeclaration(value);
    return Object.freeze({
      expression: nodes.publish(expression), type: types.publish(receiver),
      ...(symbol && { symbol: symbols.publish(symbol) }),
      ...(declaration && { declaration: nodes.publish(declaration) }),
      ...(value && { valueSymbol: symbols.publish(value) }),
      ...(target && { valueDeclaration: nodes.publish(target) }),
    });
  }

  function select<Stop>(
    input: PublicNode, access: NodeRef, admit: () => Stop | null, receiver: SelectedReceiver,
    argument?: NodeRef, argumentType?: Location<Type>,
  ): Acquisition<ResolvedSourcePropertyAccessInfo, Stop> {
    const result = Checker.GetTypeAtLocation(checker, access);
    if (!result) return { kind: "unavailable" };
    const source = argument
      ? IsStringOrNumericLiteralLike(argument) ? Checker.GetSymbolAtLocation(checker, argument) : undefined
      : Checker.GetSymbolAtLocation(checker, access);
    const symbol = Checker.getResolvedSymbolOrNil(checker, access) ?? source;
    const mode = accessMode(access);
    const declarations = symbol && CompilerSymbol.Declarations(symbol);
    let getter: NodeRef | undefined;
    let setter: NodeRef | undefined;
    if (declarations) {
      for (let index = 0; index < declarations.length; index++) {
        const denied = admit();
        if (denied !== null) return { kind: "refused", stop: denied };
        const declaration = declarations.get(index);
        if (!declaration) return { kind: "unavailable" };
        if (IsGetAccessorDeclaration(declaration)) {
          if (getter) return { kind: "unavailable" };
          getter = declaration;
        }
        if (IsSetAccessorDeclaration(declaration)) {
          if (setter) return { kind: "unavailable" };
          setter = declaration;
        }
      }
    }
    const index = !symbol && argumentType
      ? Checker.getApplicableIndexInfo(checker, types.require(receiver.type), argumentType) : undefined;
    const declared = source && primaryDeclaration(source);
    const selected = symbol ? primaryDeclaration(symbol) : index && IndexInfo.Declaration(index);
    const data = !getter && !setter ? selected : undefined;
    const read = mode === "write" ? undefined : getter ?? data;
    const write = mode === "read" || mode === "delete" ? undefined : setter ?? data;
    const optionalChain = IsOptionalChain(access);
    const writable = !optionalChain && (symbol
      ? !Checker.isAssignmentToReadonlyEntity(checker, access, symbol, AssignmentKindDefinite)
      : !!index && !IndexInfo.IsReadonly(index));
    const base = {
      expression: input, receiver, writable, optionalChain, callCallee: Checker.isMethodAccessForCall(checker, access),
      ...(source && { sourceSymbol: symbols.publish(source) }),
      ...(declared && { sourceDeclaration: nodes.publish(declared) }),
      ...(symbol && { selectedSymbol: symbols.publish(symbol) }),
      ...(selected && { selectedDeclaration: nodes.publish(selected) }),
      ...(read && { selectedReadDeclaration: nodes.publish(read) }),
      ...(write && { selectedWriteDeclaration: nodes.publish(write) }),
    };
    const sourceReadType = types.publish(result);
    if (mode === "read" || mode === "delete") {
      return { kind: "complete", value: Object.freeze({ ...base, accessMode: mode, sourceReadType }) };
    }
    const written = symbol ? Checker.getWriteTypeOfSymbol(checker, symbol) : result;
    if (!written) return { kind: "unavailable" };
    const sourceWriteType = types.publish(written);
    return mode === "write"
      ? { kind: "complete", value: Object.freeze({ ...base, accessMode: mode, sourceWriteType }) }
      : { kind: "complete", value: Object.freeze({ ...base, accessMode: mode, sourceReadType, sourceWriteType }) };
  }

  function property<Stop>(
    input: PublicNode | undefined, admit: () => Stop | null,
  ): Acquisition<ResolvedSourcePropertyAccessInfo, Stop> {
    const cut = admit();
    if (cut !== null) return { kind: "refused", stop: cut };
    if (!input || !checked) return { kind: "unavailable" };
    const access = nodes.require(input);
    if (!IsPropertyAccessExpression(access)) return { kind: "unavailable" };
    const receiver = receiverAt(access);
    return receiver ? select(input, access, admit, receiver) : { kind: "unavailable" };
  }

  function element<Stop>(
    input: PublicNode | undefined, admit: () => Stop | null,
  ): Acquisition<ResolvedSourceElementAccessInfo, Stop> {
    const cut = admit();
    if (cut !== null) return { kind: "refused", stop: cut };
    if (!input || !checked) return { kind: "unavailable" };
    const access = nodes.require(input);
    if (!IsElementAccessExpression(access)) return { kind: "unavailable" };
    const receiver = receiverAt(access);
    const key = Node.AsElementAccessExpression(access)?.value.ArgumentExpression;
    const type = key && Checker.GetTypeAtLocation(checker, key);
    if (!receiver || !key || !type) return { kind: "unavailable" };
    const base = select(input, access, admit, receiver, key, type);
    if (base.kind !== "complete") return base;
    const index = Type.IsNumberLiteral(type) ? getNumberLiteralValue(type).$value : undefined;
    return {
      kind: "complete",
      value: Object.freeze({
        ...base.value, argument: Object.freeze({ expression: nodes.publish(key), type: types.publish(type) }),
        ...(index !== undefined && { selectedElementIndex: index }),
      }),
    };
  }
  return {
    getResolvedPropertyAccessInfo: selectionQuery<ResolvedSourcePropertyAccessInfo>(property),
    getResolvedElementAccessInfo: selectionQuery<ResolvedSourceElementAccessInfo>(element),
  };
}
