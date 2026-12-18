import { sameLocation, type Location } from "@tsonic/typescript-runtime";
import { toHostString } from "@gotots/gostdlib/internal/portable/utf8/codec.js";
import { IsWriteAccess, IsWriteOnlyAccess, Node } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";
import {
  IsCallExpression, IsElementAccessExpression, IsGetAccessorDeclaration, IsPropertyAccessExpression,
  IsSetAccessorDeclaration, IsSyntheticExpression,
} from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast_generated.js";
import { IsOptionalChain, IsStringOrNumericLiteralLike } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/utilities.js";
import { Symbol as CompilerSymbol } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/symbol.js";
import { SymbolFlagsAlias } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/symbolflags.js";
import { Checker } from "../modules/github.com/microsoft/!type!script/tsc/internal/checker/checker.js";
import { Signature, type Type } from "../modules/github.com/microsoft/!type!script/tsc/internal/checker/types.js";
import { collect, scope } from "./references.js";
import type { NodeRef, syntaxReader } from "./syntax.js";
import type {
  Acquisition, CallSelection, Checker as Queries, MemberSelection, Node as PublicNode,
  Signature as PublicSignature, SymbolReference, Type as PublicType,
} from "./api.js";

export function checkerQueries(checker: { value: Checker }, nodes: ReturnType<typeof syntaxReader>["nodes"]) {
  const symbols = scope<Location<CompilerSymbol>, SymbolReference>("symbol");
  const signatures = scope<Location<Signature>, PublicSignature>("signature");
  const types = scope<Location<Type>, PublicType>("type");

  function resolveAlias(symbol: Location<CompilerSymbol>) {
    return (CompilerSymbol.Flags(symbol) & SymbolFlagsAlias) !== 0
      ? Checker.GetAliasedSymbol(checker, symbol)
      : symbol;
  }

  function calleeDeclaration(expression: NodeRef, signature: Location<Signature>) {
    const symbol = Checker.GetSymbolAtLocation(checker, expression);
    const target = symbol && resolveAlias(symbol);
    if (!target) return undefined;
    const declaration = Signature.Declaration(signature);
    if (declaration && collect(CompilerSymbol.Declarations(target)).some(node => sameLocation(node, declaration))) {
      return nodes.publish(declaration);
    }
    const value = CompilerSymbol.ValueDeclaration(target);
    return value && nodes.publish(value);
  }

  function acquireResolvedCall<Stop>(input: PublicNode | undefined, admit: () => Stop | null): Acquisition<CallSelection, Stop> {
    const stop = admit();
    if (stop !== null) return { kind: "refused", stop };
    if (!input) return { kind: "unavailable" };
    const call = nodes.require(input);
    if (!IsCallExpression(call)) return { kind: "unavailable" };
    const expression = Node.Expression(call);
    const signature = Checker.GetResolvedSignature(checker, call);
    if (!expression || !signature) return { kind: "unavailable" };
    const parameters = collect(Signature.Parameters(signature));
    const sourceArguments = collect(Node.Arguments(call));
    const effective = Checker.getEffectiveCallArguments(checker, call);
    const bindings = [];
    const rest = Signature.HasRestParameter(signature);
    let sourceArgumentIndex = 0;
    for (let index = 0; index < effective.length; index++) {
      const denied = admit();
      if (denied !== null) return { kind: "refused", stop: denied };
      const argument = effective.get(index);
      if (!argument) return { kind: "unavailable" };
      const origin = IsSyntheticExpression(argument) ? argument.value.Parent : argument;
      while (sourceArgumentIndex < sourceArguments.length && !sameLocation(sourceArguments[sourceArgumentIndex], origin)) {
        sourceArgumentIndex++;
      }
      if (sourceArgumentIndex === sourceArguments.length) return { kind: "unavailable" };
      const parameterIndex = rest ? Math.min(index, parameters.length - 1) : index;
      if (!parameters[parameterIndex]) return { kind: "unavailable" };
      bindings.push({ sourceArgumentIndex, parameterIndex, effectiveArgumentIndex: index });
    }
    return {
      kind: "complete",
      value: {
        call: input, optionalChain: IsOptionalChain(call),
        signature: signatures.publish(signature),
        callee: { expression: nodes.publish(expression), selectedDeclaration: calleeDeclaration(expression, signature) },
        parameters: parameters.map(symbols.publish),
        sourceArguments: sourceArguments.map(nodes.publish),
        arguments: bindings,
      },
    };
  }

  function acquireMember<Stop>(input: PublicNode, admit: () => Stop | null): Acquisition<MemberSelection, Stop> {
    const stop = admit();
    if (stop !== null) return { kind: "refused", stop };
    const access = nodes.require(input);
    const target = IsElementAccessExpression(access)
      ? Node.AsElementAccessExpression(access)?.value.ArgumentExpression
      : IsPropertyAccessExpression(access) ? access : undefined;
    if (!target || (target !== access && !IsStringOrNumericLiteralLike(target))) return { kind: "unavailable" };
    const symbol = Checker.GetSymbolAtLocation(checker, target);
    if (!symbol) return { kind: "unavailable" };
    const accessMode = IsWriteOnlyAccess(access) ? "write" : IsWriteAccess(access) ? "read-write" : "read";
    const declarations = CompilerSymbol.Declarations(symbol);
    let getter: NodeRef | undefined;
    let setter: NodeRef | undefined;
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
    const data = !getter && !setter ? CompilerSymbol.ValueDeclaration(symbol) : undefined;
    const read = accessMode === "write" ? undefined : getter ?? data;
    const write = accessMode === "read" ? undefined : setter ?? data;
    if ((!read && accessMode !== "write") || (!write && accessMode !== "read")) return { kind: "unavailable" };
    return {
      kind: "complete",
      value: {
        accessMode,
        selectedReadDeclaration: read && nodes.publish(read),
        selectedWriteDeclaration: write && nodes.publish(write),
      },
    };
  }

  const queries: Queries = {
    getSymbolAtLocation(input) {
      const symbol = input && Checker.GetSymbolAtLocation(checker, nodes.require(input));
      return symbol && symbols.publish(symbol);
    },
    getAliasedSymbol(input) {
      const symbol = resolveAlias(symbols.require(input));
      return symbol && symbols.publish(symbol);
    },
    getExportsOfModule(input) {
      return collect(Checker.GetExportsOfModule(checker, symbols.require(input))).map(symbol => ({
        name: toHostString(CompilerSymbol.Name(symbol)), symbol: symbols.publish(symbol),
      }));
    },
    getSymbolDeclarations(input) {
      return collect(CompilerSymbol.Declarations(symbols.require(input))).map(nodes.publish);
    },
    getSignatureDeclaration(input) {
      const declaration = Signature.Declaration(signatures.require(input));
      return declaration && nodes.publish(declaration);
    },
    getTypeAtLocation(input) {
      const type = Checker.GetTypeAtLocation(checker, nodes.require(input));
      return type && types.publish(type);
    },
    typeToString(input) {
      return toHostString(Checker.TypeToString(checker, types.require(input)));
    },
    acquireResolvedCall,
    acquireMember,
  };
  return {
    queries: Object.freeze(queries),
    owns: (reference: object) => nodes.owns(reference) || symbols.owns(reference)
      || signatures.owns(reference) || types.owns(reference),
  };
}
