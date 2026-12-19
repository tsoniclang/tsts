import { toHostString } from "@gotots/gostdlib/internal/portable/utf8/codec.js";
import { Node, SourceFile } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";
import * as kind from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/kind_generated.js";
import { GetSourceFileOfNode, SkipParentheses } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/utilities.js";
import { GetTokenPosOfNode } from "../modules/github.com/microsoft/!type!script/tsc/internal/scanner/scanner.js";
import { isFixed, signed, width, type NodeRef } from "./scalars.js";
import type { SourceDomain, SourceEnvironment } from "../sdk/tsonic-api.js";

export function spelling(node: NodeRef) {
  const file = GetSourceFileOfNode(node);
  if (!file) throw new Error("Expected a written literal");
  return toHostString(SourceFile.Text(file).slice(GetTokenPosOfNode(node, file, false), Node.End(node)));
}

export interface NumericToken {
  readonly negative: boolean;
  readonly integerSuffix: boolean;
  readonly digits: string;
}

export function numericToken(expression: NodeRef): NumericToken | undefined {
  let node = SkipParentheses(expression);
  let negative = false;
  if (node?.value.Kind === kind.KindPrefixUnaryExpression) {
    const sign = Node.AsPrefixUnaryExpression(node)?.value;
    if (!sign || sign.Operator !== kind.KindMinusToken && sign.Operator !== kind.KindPlusToken) return undefined;
    negative = sign.Operator === kind.KindMinusToken;
    node = SkipParentheses(sign.Operand);
  }
  if (!node) return undefined;
  const integerSuffix = node.value.Kind === kind.KindBigIntLiteral;
  if (!integerSuffix && node.value.Kind !== kind.KindNumericLiteral) return undefined;
  const raw = spelling(node).replaceAll("_", "");
  return { negative, integerSuffix, digits: integerSuffix ? raw.slice(0, -1) : raw };
}

function unsignedMagnitude(digits: string): bigint | undefined {
  if (/^0(?:[xX][\da-fA-F]+|[oO][0-7]+|[bB][01]+)$/.test(digits)) {
    const significant = digits.slice(2).replace(/^0+/, "");
    if (significant.length > 128) return undefined;
    return significant.length ? BigInt(digits.slice(0, 2) + significant) : 0n;
  }
  const parts = /^(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(digits);
  if (!parts) return undefined;
  const fraction = parts[2] ?? "";
  const significand = (parts[1] ?? "") + fraction;
  if (!significand) return undefined;
  const nonzero = significand.replace(/^0+/, "");
  if (!nonzero) return 0n;
  const exponent = Number(parts[3] ?? 0) - fraction.length;
  const size = nonzero.length + exponent;
  if (!Number.isSafeInteger(size) || size < 1 || size > 39) return undefined;
  if (exponent < 0 && /[^0]/.test(nonzero.slice(size))) return undefined;
  return BigInt(nonzero.slice(0, size).padEnd(size, "0"));
}

export function integerValue(token: NumericToken): bigint | undefined {
  const magnitude = unsignedMagnitude(token.digits);
  if (magnitude === undefined) return undefined;
  return token.negative ? -magnitude : magnitude;
}

export function fits(
  domain: SourceDomain, node: NodeRef, environment: SourceEnvironment,
  need: (site: NodeRef, fact: string) => void,
) {
  if (domain === "char") {
    const expression = SkipParentheses(node);
    return !!expression && (expression.value.Kind === kind.KindStringLiteral
      || expression.value.Kind === kind.KindNoSubstitutionTemplateLiteral)
      && toHostString(Node.Text(expression)).length === 1;
  }
  const token = numericToken(node);
  if (!token) return false;
  if (domain === "bigint") return token.integerSuffix;
  if (domain === "decimal") {
    need(node, "decimal format");
    return false;
  }
  if (!isFixed(domain)) return !token.integerSuffix &&
    (domain === "float16" || domain === "float32" || domain === "float64");
  const bits = width(domain, environment.nativeWidth);
  if (bits === undefined) {
    need(node, "native integer width");
    return false;
  }
  const value = integerValue(token);
  if (value === undefined) return false;
  const isSigned = signed(domain);
  const limit = 1n << BigInt(bits - (isSigned ? 1 : 0));
  return value >= (isSigned ? -limit : 0n) && value < limit;
}
