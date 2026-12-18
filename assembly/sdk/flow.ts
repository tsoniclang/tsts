import type { Location } from "@tsonic/typescript-runtime";
import { Node } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";
import {
  IsBlock, IsGetAccessorDeclaration, IsObjectLiteralExpression, IsPropertyAssignment,
  IsSetAccessorDeclaration, IsShorthandPropertyAssignment, IsYieldExpression,
} from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast_generated.js";
import { GetContainingFunction, IsFunctionLikeDeclaration, IsObjectLiteralMethod } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/utilities.js";
import { GetFunctionFlags, FunctionFlagsAsync, FunctionFlagsGenerator } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/functionflags.js";
import { Symbol as CompilerSymbol } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/symbol.js";
import { Checker, IterationUseAsyncYieldStar, IterationUseYieldStar } from "../modules/github.com/microsoft/!type!script/tsc/internal/checker/checker.js";
import { ContextFlagsNone } from "../modules/github.com/microsoft/!type!script/tsc/internal/checker/types.js";
import { collect } from "./references.js";
import { primaryDeclaration, type CheckerScope } from "./type-shape.js";
import { iterationReader, publishIteration } from "./iteration.js";
import { resourceReader } from "./resources.js";
import type {
  Node as PublicNode, ResolvedSourceCallableCompletionInfo, ResolvedSourceGeneratorInfo,
  ResolvedSourceObjectLiteralElementInfo, ResolvedSourceYieldInfo,
} from "./api.js";

export function selectedQuery<Result>(
  owners: CheckerScope, checked: boolean, select: (node: Location<Node>) => Result | undefined,
) {
  const selections = new WeakMap<PublicNode, Result | undefined>();
  return (input: PublicNode | undefined): Result | undefined => {
    if (!input || !checked) return undefined;
    if (selections.has(input)) return selections.get(input);
    const result = select(owners.nodes.require(input));
    selections.set(input, result);
    return result;
  };
}

function elementKind(element: Location<Node>) {
  if (IsPropertyAssignment(element)) return "property";
  if (IsShorthandPropertyAssignment(element)) return "shorthand";
  if (IsObjectLiteralMethod(element)) return "method";
  if (IsGetAccessorDeclaration(element)) return "get";
  if (IsSetAccessorDeclaration(element)) return "set";
  return undefined;
}

export function flowReader(checker: { value: Checker }, owners: CheckerScope, checked: boolean) {
  const { nodes, types, symbols } = owners;
  const { iteration, protocol } = iterationReader(checker, owners);
  const getResolvedIterationInfo = selectedQuery(owners, checked, iteration);
  const resources = resourceReader(checker, owners, getResolvedIterationInfo);

  const getResolvedObjectLiteralElementInfo = selectedQuery<ResolvedSourceObjectLiteralElementInfo>(owners, checked, element => {
    const kind = elementKind(element);
    const parent = element.value.Parent;
    if (!kind || !parent || !IsObjectLiteralExpression(parent)) return undefined;
    const literal = Checker.GetTypeAtLocation(checker, parent);
    const value = Checker.GetTypeAtLocation(checker, element);
    const source = Checker.GetSymbolOfDeclaration(checker, element);
    if (!literal || !value || !source) return undefined;
    const context = Checker.getApparentTypeOfContextualType(checker, parent, ContextFlagsNone);
    const selected = Checker.GetPropertyOfType(checker, context ?? literal, CompilerSymbol.Name(source));
    const target = context ? Checker.getContextualTypeForObjectLiteralElement(checker, element, ContextFlagsNone)
      : selected ? Checker.GetTypeOfSymbol(checker, selected) : value;
    if (!target) return undefined;
    const declarations = selected ? collect(CompilerSymbol.Declarations(selected)).map(nodes.publish) : [];
    const declaration = selected && primaryDeclaration(selected);
    return Object.freeze({
      objectLiteral: nodes.publish(parent), element: nodes.publish(element), elementKind: kind,
      objectLiteralType: types.publish(literal), sourceElementType: types.publish(value),
      sourceElementSymbol: symbols.publish(source), sourceSelectedType: types.publish(target),
      ...(context && { contextualType: types.publish(context) }),
      ...(selected && { sourceSelectedSymbol: symbols.publish(selected) }),
      ...(declaration && { sourceSelectedDeclaration: nodes.publish(declaration) }),
      sourceSelectedDeclarations: Object.freeze(declarations),
    });
  });

  const getResolvedCallableCompletionInfo = selectedQuery<ResolvedSourceCallableCompletionInfo>(owners, checked, declaration => {
    if (!IsFunctionLikeDeclaration(declaration)) return undefined;
    const body = Node.Body(declaration);
    return body && Object.freeze({
      declaration: nodes.publish(declaration),
      canFallThrough: IsBlock(body) && Checker.functionHasImplicitReturn(checker, declaration),
    });
  });

  const getResolvedGeneratorInfo = selectedQuery<ResolvedSourceGeneratorInfo>(owners, checked, declaration => {
    if (!IsFunctionLikeDeclaration(declaration)) return undefined;
    const flags = GetFunctionFlags(declaration);
    if (!(flags & FunctionFlagsGenerator)) return undefined;
    const signature = Checker.GetSignatureFromDeclaration(checker, declaration);
    const result = signature && Checker.GetReturnTypeOfSignature(checker, signature);
    if (!result) return undefined;
    const async = !!(flags & FunctionFlagsAsync);
    const iterationTypes = publishIteration(owners, Checker.getIterationTypesOfGeneratorFunctionReturnType(checker, result, async));
    return iterationTypes && Object.freeze({
      declaration: nodes.publish(declaration), generatorKind: async ? "async" : "sync",
      sourceReturnType: types.publish(result), iterationTypes,
    });
  });

  const getResolvedYieldInfo = selectedQuery<ResolvedSourceYieldInfo>(owners, checked, node => {
    if (!IsYieldExpression(node)) return undefined;
    const parent = GetContainingFunction(node);
    const generator = parent && getResolvedGeneratorInfo(nodes.publish(parent));
    if (!generator) return undefined;
    const expression = Node.Expression(node);
    const operand = expression ? Checker.checkExpressionCached(checker, expression) : checker.value.undefinedWideningType;
    const resume = Checker.GetTypeAtLocation(checker, node);
    if (!operand || !resume) return undefined;
    const async = generator.generatorKind === "async";
    const yielded = Checker.getYieldedTypeOfYieldExpression(checker, node, operand,
      types.require(generator.iterationTypes.nextType), async);
    if (!yielded) return undefined;
    const info = {
      yieldExpression: nodes.publish(node), generator, sourceYieldType: types.publish(yielded),
      sourceResumeType: types.publish(resume),
      ...(expression && { operand: Object.freeze({ expression: nodes.publish(expression), type: types.publish(operand) }) }),
    };
    if (!Node.AsYieldExpression(node)?.AsteriskToken) return Object.freeze({ ...info, yieldKind: "value" });
    if (!expression) return undefined;
    const delegation = protocol(operand, async ? IterationUseAsyncYieldStar : IterationUseYieldStar);
    if (!delegation) return undefined;
    return Object.freeze({ ...info, yieldKind: "delegate",
      delegation: Object.freeze({ ...delegation, kind: delegation.mechanism.kind, sourceIterableType: types.publish(operand) }) });
  });
  return {
    getResolvedObjectLiteralElementInfo, getResolvedCallableCompletionInfo, getResolvedIterationInfo,
    getResolvedGeneratorInfo, getResolvedYieldInfo,
    getResolvedWellKnownSymbolInfo: selectedQuery(owners, checked, resources.wellKnown),
    getResolvedResourceManagementInfo: selectedQuery(owners, checked, resources.resource),
  };
}
