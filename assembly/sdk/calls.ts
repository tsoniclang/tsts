import { sameLocation, type Location } from "@tsonic/typescript-runtime";
import { toHostString } from "@gotots/gostdlib/internal/portable/utf8/codec.js";
import { Node } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";
import {
  IsCallExpression, IsElementAccessExpression, IsNewExpression, IsPropertyAccessExpression,
  IsSpreadElement, IsSyntheticExpression,
} from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast_generated.js";
import { IsOptionalChain, SkipParentheses } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/utilities.js";
import { Symbol as CompilerSymbol } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/symbol.js";
import { Checker, getNumberLiteralValue } from "../modules/github.com/microsoft/!type!script/tsc/internal/checker/checker.js";
import { Signature, SignatureFlagsIsSignatureCandidateForOverloadFailure, Type } from "../modules/github.com/microsoft/!type!script/tsc/internal/checker/types.js";
import { selectionQuery } from "./selection.js";
import { collect } from "./references.js";
import { primaryDeclaration, type CheckerScope } from "./type-shape.js";
import type { NodeRef } from "./syntax.js";
import type {
  Acquisition, Node as PublicNode, ResolvedCallArgumentEvidence, ResolvedCallCalleeAccessEvidence,
  ResolvedCallSelectedMethodTypeArgumentEvidence, ResolvedCallSourceValueEvidence, ResolvedSourceCallInfo,
} from "./api.js";

export function callReader(
  checker: { value: Checker }, owners: CheckerScope,
  resolveAlias: (symbol: Location<CompilerSymbol>) => Location<CompilerSymbol> | undefined,
  checked: boolean,
) {
  const { nodes, signatures, symbols, types } = owners;

  function valueAt(expression: NodeRef, signature?: Location<Signature>): ResolvedCallSourceValueEvidence | undefined {
    const type = Checker.GetTypeAtLocation(checker, expression);
    if (!type) return undefined;
    const target = SkipParentheses(expression);
    const symbol = target && Checker.GetSymbolAtLocation(checker, target);
    const selected = symbol && resolveAlias(symbol);
    const declaration = symbol && primaryDeclaration(symbol);
    const endpoint = signature && Signature.Declaration(signature);
    const owner = selected && (endpoint && collect(CompilerSymbol.Declarations(selected))
      .some(node => sameLocation(node, endpoint)) ? endpoint : primaryDeclaration(selected));
    const annotation = owner && Node.Type(owner);
    return Object.freeze({
      expression: nodes.publish(expression), type: types.publish(type),
      ...(symbol && { symbol: symbols.publish(symbol) }),
      ...(declaration && { declaration: nodes.publish(declaration) }),
      ...(selected && { selectedSymbol: symbols.publish(selected) }),
      ...(owner && { selectedDeclaration: nodes.publish(owner) }),
      ...(annotation && { authoredTypeNode: nodes.publish(annotation) }),
    });
  }

  function accessAt(callee: ResolvedCallSourceValueEvidence): ResolvedCallCalleeAccessEvidence | undefined {
    const access = SkipParentheses(nodes.require(callee.expression));
    if (!access || !IsPropertyAccessExpression(access) && !IsElementAccessExpression(access)) return undefined;
    const owner = Node.Expression(access);
    const receiver = owner && valueAt(owner);
    if (!receiver) return undefined;
    const { type: resultType, ...provenance } = callee;
    const fields = { ...provenance, expression: nodes.publish(access), receiver, resultType };
    if (IsPropertyAccessExpression(access)) return Object.freeze({ ...fields, kind: "property" });
    const key = Node.AsElementAccessExpression(access)?.value.ArgumentExpression;
    const argument = key && valueAt(key);
    if (!argument) return undefined;
    const indexType = types.require(argument.type);
    const index = Type.IsNumberLiteral(indexType) ? getNumberLiteralValue(indexType).$value : undefined;
    return Object.freeze({
      ...fields, kind: "element", argument, ...(index !== undefined && { selectedElementIndex: index }),
    });
  }

  function methodTypes(call: NodeRef, selected: Location<Signature>) {
    const argumentsList = collect(Checker.GetTypeArgumentsForResolvedSignature(checker, selected));
    if (!argumentsList.length) return undefined;
    const parameters = collect(Signature.TypeParameters(Signature.Target(selected) ?? selected));
    if (parameters.length !== argumentsList.length) throw new Error("Inconsistent signature substitution");
    const authored = Node.TypeArguments(call);
    return Object.freeze(parameters.map((parameter, index): ResolvedCallSelectedMethodTypeArgumentEvidence => {
      const symbol = Type.Symbol(parameter);
      const type = argumentsList[index];
      if (!symbol || !type) throw new Error("Missing selected signature parameter");
      const explicit = index < authored.length ? authored.get(index) : undefined;
      return Object.freeze({
        typeParameterName: toHostString(CompilerSymbol.Name(symbol)),
        typeParameter: types.publish(parameter), selectedType: types.publish(type),
        ...(explicit && { explicitTypeNode: nodes.publish(explicit) }),
      });
    }));
  }

  function selectedParameters(signature: Location<Signature>) {
    const parameters = collect(Signature.Parameters(signature));
    const restIndex = Signature.HasRestParameter(signature) ? parameters.length - 1 : -1;
    const required = Checker.getMinArgumentCount(checker, signature);
    return Object.freeze(parameters.map((parameter, index) => {
      const declaration = primaryDeclaration(parameter);
      const annotation = declaration && Node.Type(declaration);
      const type = Checker.GetTypeOfSymbol(checker, parameter);
      if (!type) throw new Error("Missing selected parameter type");
      const rest = index === restIndex;
      return Object.freeze({
        parameterIndex: index, parameterName: toHostString(CompilerSymbol.Name(parameter)),
        parameterSymbol: symbols.publish(parameter), selectedType: types.publish(type),
        ...(declaration && { parameterDeclaration: nodes.publish(declaration) }),
        ...(annotation && { authoredTypeNode: nodes.publish(annotation) }),
        acceptsOmission: index >= required, rest,
      });
    }));
  }

  function select<Stop>(input: PublicNode | undefined, admit: () => Stop | null): Acquisition<ResolvedSourceCallInfo, Stop> {
    const stop = admit();
    if (stop !== null) return { kind: "refused", stop };
    if (!input || !checked) return { kind: "unavailable" };
    const call = nodes.require(input);
    if (!IsCallExpression(call) && !IsNewExpression(call)) return { kind: "unavailable" };
    const expression = Node.Expression(call);
    const signature = Checker.GetResolvedSignature(checker, call);
    if (!expression || !signature || sameLocation(signature, checker.value.unknownSignature)
        || Signature.Flags(signature) & SignatureFlagsIsSignatureCandidateForOverloadFailure) return { kind: "unavailable" };
    const callee = valueAt(expression, signature);
    const result = Checker.GetTypeAtLocation(checker, call);
    if (!callee || !result) return { kind: "unavailable" };
    const access = accessAt(callee);
    const untyped = sameLocation(signature, checker.value.anySignature);
    const parameters = untyped ? [] : selectedParameters(signature);
    const restIndex = Signature.HasRestParameter(signature) ? parameters.length - 1 : -1;
    const authored = Node.Arguments(call);
    const sourceArguments: ResolvedCallSourceValueEvidence[] = [];
    const bindings: ResolvedCallArgumentEvidence[] = [];
    const effective = untyped ? authored : Checker.getEffectiveCallArguments(checker, call);
    let next = 0;
    for (let index = 0; index < authored.length; index++) {
      const denied = admit();
      if (denied !== null) return { kind: "refused", stop: denied };
      const source = authored.get(index);
      if (!source) return { kind: "unavailable" };
      const spread = IsSpreadElement(source);
      const operand = spread ? Node.Expression(source) : source;
      const actual = operand && Checker.GetTypeAtLocation(checker, operand);
      if (!actual) return { kind: "unavailable" };
      sourceArguments.push(Object.freeze({ expression: nodes.publish(source), type: types.publish(actual) }));
      if (untyped) continue;
      let offset = 0;
      while (next < effective.length) {
        const argument = effective.get(next);
        if (!argument) return { kind: "unavailable" };
        const synthetic = IsSyntheticExpression(argument);
        if (!sameLocation(synthetic ? argument.value.Parent : argument, source)) break;
        if (offset > 0) {
          const cut = admit();
          if (cut !== null) return { kind: "refused", stop: cut };
        }
        const sequence = synthetic ? Node.AsSyntheticExpression(argument)?.IsSpread === true : spread;
        const formal = restIndex < 0 ? next : Math.min(next, restIndex);
        if (!parameters[formal]) return { kind: "unavailable" };
        const incoming = synthetic ? Checker.checkExpression(checker, argument) : actual;
        const outgoing = sequence ? Checker.getRestTypeAtPosition(checker, signature, next, false)
          : Checker.tryGetTypeAtPosition(checker, signature, next);
        if (!incoming || !outgoing) return { kind: "unavailable" };
        bindings.push(Object.freeze({
          sourceArgumentIndex: index, effectiveArgumentIndex: next,
          sourceForm: sequence ? "spread-sequence" : synthetic ? "spread-element" : "value",
          ...(synthetic && { spreadElementIndex: offset }),
          sourceParameterIndex: formal,
          sourceParameterForm: formal !== restIndex ? "parameter" : sequence ? "rest-sequence" : "rest-element",
          selectedArgumentType: types.publish(incoming), selectedParameterType: types.publish(outgoing),
        }));
        next++;
        offset++;
      }
      if (!spread && offset !== 1) return { kind: "unavailable" };
    }
    if (!untyped && next !== effective.length) return { kind: "unavailable" };
    const method = !untyped && methodTypes(call, signature);
    return {
      kind: "complete",
      value: Object.freeze({
        call: input, optionalChain: IsOptionalChain(call),
        outcome: untyped ? "untyped" : "applicable", sourceSelectedSignatureKind: untyped ? "untyped" : "resolved",
        selectedSignature: signatures.publish(signature), sourceResultType: types.publish(result), sourceCallee: callee,
        ...(access && { sourceCalleeAccess: access, sourceReceiver: access.receiver }),
        ...(method && { sourceSelectedMethodTypeArguments: method }),
        sourceSelectedSignatureParameters: Object.freeze(parameters),
        sourceArguments: Object.freeze(sourceArguments), sourceArgumentBindings: Object.freeze(bindings),
      }),
    };
  }

  return selectionQuery<ResolvedSourceCallInfo>(select);
}
