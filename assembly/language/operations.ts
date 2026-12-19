import { Node } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";
import * as token from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/kind_generated.js";
import { SourceLanguage } from "../modules/github.com/microsoft/!type!script/tsc/internal/checker/source.js";
import { Type } from "../modules/github.com/microsoft/!type!script/tsc/internal/checker/types.js";
import { fits, numericToken } from "./literals.js";
import { isFixed, numeric, type NodeRef, type TypeRef, type ScalarRegistry } from "./scalars.js";
import type { NumericDomain, NumericOperator, SourceDomain, SourceEnvironment } from "../sdk/tsonic-api.js";

const operators = new Map<token.Kind, NumericOperator>([
  [token.KindPlusToken, "+"], [token.KindMinusToken, "-"], [token.KindAsteriskToken, "*"],
  [token.KindSlashToken, "/"], [token.KindPercentToken, "%"], [token.KindAsteriskAsteriskToken, "**"],
  [token.KindLessThanToken, "<"], [token.KindGreaterThanToken, ">"], [token.KindLessThanEqualsToken, "<="],
  [token.KindGreaterThanEqualsToken, ">="], [token.KindEqualsEqualsToken, "=="],
  [token.KindExclamationEqualsToken, "!="], [token.KindEqualsEqualsEqualsToken, "==="],
  [token.KindExclamationEqualsEqualsToken, "!=="], [token.KindLessThanLessThanToken, "<<"],
  [token.KindGreaterThanGreaterThanToken, ">>"], [token.KindGreaterThanGreaterThanGreaterThanToken, ">>>"],
  [token.KindAmpersandToken, "&"], [token.KindBarToken, "|"], [token.KindCaretToken, "^"],
]);

interface BinaryChoice {
  readonly operator: NumericOperator;
  readonly left: SourceDomain;
  readonly right: SourceDomain;
  readonly domain: NumericDomain;
  readonly fitted: TypeRef | undefined;
}

export function unaryOperator(operator: token.Kind): "+" | "-" | "~" | undefined {
  switch (operator) {
    case token.KindPlusToken: return "+";
    case token.KindMinusToken: return "-";
    case token.KindTildeToken: return "~";
    default: return undefined;
  }
}

function native(type: TypeRef | undefined): type is TypeRef {
  return !!type && Type.IsSourceScalar(type);
}

function present<Value>(value: Value | undefined): Value {
  if (value === undefined) throw new Error("Incomplete compiler source operation");
  return value;
}

export function sourceOperations(
  scalars: ScalarRegistry, environment: SourceEnvironment,
  requireFact: (site: NodeRef, fact: string) => void,
) {
  const binaries = new WeakMap<Node, BinaryChoice[]>();

  function binary(node: NodeRef, typeAt: (node: NodeRef) => TypeRef | undefined) {
    const expression = Node.AsBinaryExpression(node)?.value;
    if (!expression?.OperatorToken || !expression.Left || !expression.Right) return undefined;
    const choices = binaries.get(expression.OperatorToken.value);
    if (!choices) return undefined;
    const left = scalars.domain(typeAt(expression.Left));
    const right = scalars.domain(typeAt(expression.Right));
    return choices.find(choice => choice.left === left && choice.right === right);
  }

  function fittedOperand(node: NodeRef, typeAt: (node: NodeRef) => TypeRef | undefined) {
    let operand = node;
    while (operand.value.Parent?.value.Kind === token.KindParenthesizedExpression) operand = operand.value.Parent;
    const parent = operand.value.Parent;
    if (parent?.value.Kind !== token.KindBinaryExpression) return undefined;
    const selected = binary(parent, typeAt);
    if (!selected?.fitted) return undefined;
    const expression = present(Node.AsBinaryExpression(parent)).value;
    if (operand.value !== expression.Left?.value && operand.value !== expression.Right?.value) return undefined;
    const prior = expression.Left?.value === operand.value ? selected.left : selected.right;
    return prior === selected.domain ? undefined : selected.fitted;
  }

  function fitsDomain(domain: SourceDomain, node: NodeRef) {
    return fits(domain, node, environment, requireFact);
  }

  const language = SourceLanguage.$zero();
  const implementations = {
    Intrinsic(declaration, symbol, create) {
      return scalars.intrinsic(present(declaration), present(symbol), present(create));
    },
    Literal(node, contextual) {
      if (!native(contextual)) return undefined;
      const expression = present(node);
      if (expression.value.Parent?.value.Kind === token.KindPrefixUnaryExpression) return undefined;
      return fitsDomain(present(scalars.domain(contextual)), expression) ? contextual : undefined;
    },
    Unary(node, operand, contextual, reject) {
      const expression = present(node);
      const operator = unaryOperator(present(Node.AsPrefixUnaryExpression(expression)).value.Operator);
      if (operator === undefined) return undefined;
      if (native(contextual) && numericToken(expression)) {
        return fitsDomain(present(scalars.domain(contextual)), expression) ? contextual : present(reject)();
      }
      if (!native(operand)) return undefined;
      const domain = present(scalars.domain(operand));
      if (!numeric(domain) || operator === "~" && !isFixed(domain)) return present(reject)();
      return operand;
    },
    Binary(left, leftType, operatorNode, right, rightType, booleanType, reject) {
      const subject = present(operatorNode).value;
      const operator = operators.get(subject.Kind);
      if (!operator) return undefined;
      const leftDomain = scalars.domain(leftType);
      const rightDomain = scalars.domain(rightType);
      const remember = (domain: NumericDomain, fitted?: TypeRef) => {
        const choices = binaries.get(subject) ?? [];
        if (!choices.some(choice => choice.left === leftDomain && choice.right === rightDomain)) {
          choices.push({ operator, left: present(leftDomain), right: present(rightDomain), domain, fitted });
          binaries.set(subject, choices);
        }
      };
      if (!native(leftType) && !native(rightType)) {
        if (numeric(leftDomain) && leftDomain === rightDomain) remember(leftDomain);
        return undefined;
      }
      const domainType = present(native(leftType) ? leftType : rightType);
      const domain = present(scalars.domain(domainType));
      const invalid = present(reject);
      if (operator === "<<" || operator === ">>" || operator === ">>>") {
        if (!native(leftType) || !isFixed(domain)) return invalid();
        if (!(rightDomain && isFixed(rightDomain)) && !fitsDomain("uint32", present(right))) return invalid();
        remember(domain);
        return leftType;
      }
      if (leftDomain !== domain && !fitsDomain(domain, present(left))) return invalid();
      if (rightDomain !== domain && !fitsDomain(domain, present(right))) return invalid();
      if (numeric(domain)) remember(domain, leftDomain === rightDomain ? undefined : domainType);
      switch (operator) {
        case "==": case "!=": case "===": case "!==": return present(booleanType);
        case "<": case "<=": case ">": case ">=": return numeric(domain) ? present(booleanType) : invalid();
        case "&": case "^": case "|": return isFixed(domain) ? domainType : invalid();
        case "**": return invalid();
        default: return numeric(domain) ? domainType : invalid();
      }
    },
  } satisfies { [Key in keyof SourceLanguage]-?: NonNullable<SourceLanguage[Key]> };
  return { language: Object.assign(language, implementations), binary, fittedOperand };
}

export type SourceOperations = ReturnType<typeof sourceOperations>;
