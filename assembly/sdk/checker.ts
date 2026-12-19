import type { Location } from "@tsonic/typescript-runtime";
import { flowReader } from "./flow.js";
import { memberReader } from "./members.js";
import { callReader } from "./calls.js";
import { fromHostString, toHostString } from "@gotots/gostdlib/internal/portable/utf8/codec.js";
import { Node } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";
import {
  IsElementAccessExpression, IsPropertyAccessExpression,
  IsIdentifier, IsShorthandPropertyAssignment,
} from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast_generated.js";
import {
  IsOptionalChain, IsFunctionLike, IsStringOrNumericLiteralLike, OEKAll, OEKExpressionsWithTypeArguments,
  OEKPartiallyEmittedExpressions, SkipOuterExpressions,
} from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/utilities.js";
import { Symbol as CompilerSymbol } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/symbol.js";
import { SymbolFlagsAlias, SymbolFlagsNamespace, SymbolFlagsType, SymbolFlagsValue } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/symbolflags.js";
import { Checker } from "../modules/github.com/microsoft/!type!script/tsc/internal/checker/checker.js";
import { ContextFlagsNone, Signature, Type, TypeAlias } from "../modules/github.com/microsoft/!type!script/tsc/internal/checker/types.js";
import { primaryDeclaration, shapeQueries } from "./type-shape.js";
import { AssignmentKindDefinite } from "../modules/github.com/microsoft/!type!script/tsc/internal/checker/utilities.js";
import { collect, scope } from "./references.js";
import type { syntaxReader, NodeRef } from "./syntax.js";
import type {
  TypeCheckerQueries as Queries, Node as PublicNode,
  Signature as PublicSignature, ResolvedSourceStorageInfo, Symbol, Type as PublicType,
} from "./api.js";

export function checkerQueries(checker: { value: Checker }, nodes: ReturnType<typeof syntaxReader>["nodes"], checked: boolean) {
  const symbols = scope<Location<CompilerSymbol>, Symbol>("symbol");
  const signatures = scope<Location<Signature>, PublicSignature>("signature");
  const types = scope<Location<Type>, PublicType>("type");
  const occurrenceTypes = new WeakMap<Node, Location<Type>>();
  function typeAt(node: NodeRef) {
    const prior = occurrenceTypes.get(node.value);
    if (prior) return prior;
    const type = Checker.GetTypeAtLocation(checker, node);
    if (type) occurrenceTypes.set(node.value, type);
    return type;
  }
  const owners = { nodes, types, symbols, signatures, typeAt, expressionSymbols };
  const typeShape = shapeQueries(checker, owners);

  function propertyName(key: string | Symbol) {
    return typeof key === "string" ? fromHostString(key) : CompilerSymbol.Name(symbols.require(key));
  }

  function resolveAlias(symbol: Location<CompilerSymbol>) {
    return (CompilerSymbol.Flags(symbol) & SymbolFlagsAlias) !== 0
      ? Checker.GetAliasedSymbol(checker, symbol)
      : symbol;
  }

  function expressionSymbols(node: NodeRef) {
    const element = IsElementAccessExpression(node);
    const key = element ? Node.AsElementAccessExpression(node)?.value.ArgumentExpression : undefined;
    const location = !element ? node : key && IsStringOrNumericLiteralLike(key) ? key : undefined;
    const source = location && Checker.GetSymbolAtLocation(checker, location);
    const member = element || IsPropertyAccessExpression(node)
      ? Checker.getResolvedSymbolOrNil(checker, node) : undefined;
    const resolved = member ?? source;
    return { source, selected: resolved && resolveAlias(resolved) };
  }

  const members = memberReader(checker, owners, checked);
  function getResolvedStorageInfo(input: PublicNode | undefined): ResolvedSourceStorageInfo | undefined {
    if (!input || !checked) return undefined;
    const node = SkipOuterExpressions(nodes.require(input),
      OEKAll & ~(OEKExpressionsWithTypeArguments | OEKPartiallyEmittedExpressions));
    if (!node || IsOptionalChain(node)) return undefined;
    const storageExpression = nodes.publish(node);
    const type = typeAt(node);
    if (!type) return undefined;
    const identity = { expression: input, storageExpression, type: types.publish(type) };
    if (IsIdentifier(node)) {
      const parent = node.value.Parent;
      const symbol = parent && IsShorthandPropertyAssignment(parent) && Node.Name(parent)?.value === node.value
        ? Checker.GetShorthandAssignmentValueSymbol(checker, parent)
        : Checker.GetSymbolAtLocation(checker, node);
      if (!symbol) return undefined;
      const declaration = primaryDeclaration(symbol);
      return Object.freeze({
        ...identity, symbol: symbols.publish(symbol),
        ...(declaration && { declaration: nodes.publish(declaration) }),
        writable: !Checker.isAssignmentToReadonlyEntity(checker, node, symbol, AssignmentKindDefinite),
      });
    }
    const member = IsElementAccessExpression(node) ? members.getResolvedElementAccessInfo(storageExpression)
      : IsPropertyAccessExpression(node) ? members.getResolvedPropertyAccessInfo(storageExpression) : undefined;
    if (!member) return undefined;
    return Object.freeze({
      ...identity, writable: member.writable,
      ...(member.selectedSymbol && { symbol: member.selectedSymbol }),
      ...(member.selectedDeclaration && { declaration: member.selectedDeclaration }),
    });
  }

  const queries: Queries = {
    getResolvedStorageInfo,
    getSymbolAtLocation(input) {
      const symbol = input && Checker.GetSymbolAtLocation(checker, nodes.require(input));
      return symbol && symbols.publish(symbol);
    },
    getAliasedSymbol(input) {
      const symbol = input && resolveAlias(symbols.require(input));
      return symbol && symbols.publish(symbol);
    },
    getContextualType(input) {
      const type = input && Checker.GetContextualType(checker, nodes.require(input), ContextFlagsNone);
      return type && types.publish(type);
    },
    getSignatureParameters(input) {
      return input ? collect(Signature.Parameters(signatures.require(input))).map(symbols.publish) : [];
    },
    getSignatureThisParameter(input) {
      const symbol = input && Signature.ThisParameter(signatures.require(input));
      return symbol && symbols.publish(symbol);
    },
    getReturnTypeOfSignature: typeShape.getReturnTypeOfSignature,
    getConstructSignaturesOfType: typeShape.getConstructSignatures,
    getConstantValue: typeShape.getConstantValue,
    getModuleSymbolFromSpecifier(input) {
      const specifier = input && nodes.require(input);
      if (!specifier || !IsStringOrNumericLiteralLike(specifier)) return undefined;
      const symbol = Checker.GetSymbolAtLocation(checker, specifier);
      return symbol && symbols.publish(symbol);
    },
    getResolvedExternalModuleSymbol(input, dontResolveAlias = false) {
      const symbol = input && Checker.resolveExternalModuleSymbol(checker, symbols.require(input), dontResolveAlias);
      return symbol && symbols.publish(symbol);
    },
    getExportsOfModule(input) {
      return input ? collect(Checker.GetExportsOfModule(checker, symbols.require(input))).map(symbols.publish) : [];
    },
    getLexicallyResolvedSymbol(input) {
      const node = input && nodes.require(input);
      if (!node || !IsIdentifier(node)) return undefined;
      const symbol = Checker.ResolveName(checker, Node.Text(node), node,
        SymbolFlagsValue | SymbolFlagsType | SymbolFlagsNamespace | SymbolFlagsAlias, false);
      return symbol && symbols.publish(symbol);
    },
    getWriteTypeOfSymbol(input) {
      const type = input && Checker.getWriteTypeOfSymbol(checker, symbols.require(input));
      return type && types.publish(type);
    },
    getSignatureFromDeclaration(input) {
      const node = input && nodes.require(input);
      if (!node || !IsFunctionLike(node)) return undefined;
      const signature = Checker.GetSignatureFromDeclaration(checker, node);
      return signature && signatures.publish(signature);
    },
    getSymbolDeclarations(input) {
      return input ? collect(CompilerSymbol.Declarations(symbols.require(input))).map(nodes.publish) : [];
    },
    getSymbolName(input) {
      return input ? toHostString(CompilerSymbol.Name(symbols.require(input))) : "";
    },
    getSymbolValueDeclaration(input) {
      const declaration = input && CompilerSymbol.ValueDeclaration(symbols.require(input));
      return declaration && nodes.publish(declaration);
    },
    getPrimarySymbolDeclaration(input) {
      const declaration = input && primaryDeclaration(symbols.require(input));
      return declaration && nodes.publish(declaration);
    },
    getRootSymbols(input) {
      return input ? collect(Checker.GetRootSymbols(checker, symbols.require(input))).map(symbols.publish) : [];
    },
    getTypeOfSymbol(input) {
      const type = input && Checker.GetTypeOfSymbol(checker, symbols.require(input));
      return type && types.publish(type);
    },
    getDeclaredTypeOfSymbol(input) {
      const type = input && Checker.GetDeclaredTypeOfSymbol(checker, symbols.require(input));
      return type && types.publish(type);
    },
    getPropertyOfType(input, key) {
      const symbol = input && Checker.GetPropertyOfType(checker, types.require(input), propertyName(key));
      return symbol && symbols.publish(symbol);
    },
    getTypeOfPropertyOfType(input, key) {
      const type = input && Checker.GetTypeOfPropertyOfType(checker, types.require(input), propertyName(key));
      return type && types.publish(type);
    },
    getSignatureDeclaration(input) {
      const declaration = input && Signature.Declaration(signatures.require(input));
      return declaration && nodes.publish(declaration);
    },
    getTypeAtLocation(input) {
      const type = typeAt(nodes.require(input));
      return type && types.publish(type);
    },
    getTypeFromTypeNode(input) {
      const type = input && Checker.GetTypeFromTypeNode(checker, nodes.require(input));
      return type && types.publish(type);
    },
    getTypeSymbol(input) {
      const symbol = input && Type.Symbol(types.require(input));
      return symbol && symbols.publish(symbol);
    },
    getTypeAliasSymbol(input) {
      const alias = input && Type.Alias(types.require(input));
      const symbol = alias && TypeAlias.Symbol(alias);
      return symbol && symbols.publish(symbol);
    },
    getTypeAliasArguments(input) {
      const alias = input && Type.Alias(types.require(input));
      return alias ? collect(TypeAlias.TypeArguments(alias)).map(types.publish) : [];
    },
    getTypeOfSymbolAtLocation(symbol, input) {
      const type = Checker.GetTypeOfSymbolAtLocation(checker, symbols.require(symbol), nodes.require(input));
      return type && types.publish(type);
    },
    typeToString(input) {
      return toHostString(Checker.TypeToString(checker, types.require(input)));
    },
    getResolvedCallInfo: callReader(checker, owners, checked),
    ...members,
    ...flowReader(checker, owners, checked),
  };
  return {
    queries: Object.freeze(queries),
    owners,
    typeShape,
    owns: (reference: object) => nodes.owns(reference) || symbols.owns(reference)
      || signatures.owns(reference) || types.owns(reference),
  };
}
