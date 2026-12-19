import type { GoString } from "@gotots/runtime/string-value.js";
import type { RuntimeSlice } from "@gotots/runtime/slice.js";
import type { Location } from "@tsonic/typescript-runtime";
import { Node, SourceFile, type FileReference } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";
import * as kind from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/kind_generated.js";
import { PositionMap } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/positionmap.js";
import { TextRange } from "../modules/github.com/microsoft/!type!script/tsc/internal/core/text.js";
import * as wire from "../modules/github.com/microsoft/!type!script/tsc/internal/api/encoder/encoder.js";
import { getChildrenPropertyMask, getNodeCommonData, getNodeDataType } from "../modules/github.com/microsoft/!type!script/tsc/internal/api/encoder/encoder_generated.js";
import { TargetAstEncodingError, type TargetAstResourceBudget } from "./print-budget.js";
import type { NodeRef, FileRef } from "./syntax.js";

export function printData(file: FileRef, budget: TargetAstResourceBudget) {
  const offsets: number[] = [];
  const strings: GoString[] = [];
  const extended: number[] = [];
  const structured: number[] = [];
  const positions = SourceFile.GetPositionMap(file);
  const absent = wire.noStructuredData$uint32;
  let length = 0;
  function position(offset: number) {
    return offset < 0 ? 0 : PositionMap.UTF8ToUTF16(positions, offset);
  }
  function add(text: GoString) {
    const size = Number(text.sourceLength());
    budget.reserveString(size);
    const index = offsets.length;
    offsets.push(length, length + size);
    length += size;
    strings.push(text);
    return index;
  }
  function references(entries: RuntimeSlice<Location<FileReference> | undefined>) {
    if (entries.length === 0) return absent;
    const start = structured.length;
    appendArrayHeader(structured, entries.length, budget);
    for (let index = 0; index < entries.length; index++) {
      const ref = entries.get(index)?.value;
      if (!ref) throw new TargetAstEncodingError("Missing file reference");
      appendArrayHeader(structured, 5, budget);
      appendMessagePackUint(structured, position(TextRange.Pos(ref.TextRange)), budget);
      appendMessagePackUint(structured, position(TextRange.End(ref.TextRange)), budget);
      appendMessagePackString(structured, ref.FileName, budget);
      appendMessagePackUint(structured, ref.ResolutionMode, budget);
      appendStructuredBytes(structured, budget, ref.Preserve ? 0xc3 : 0xc2);
    }
    return start;
  }
  function extend(node: NodeRef) {
    const offset = extended.length * 4;
    const type = node.value.Kind;
    if (type === kind.KindSourceFile) {
      budget.reserveExtendedWords(20);
      const text = add(SourceFile.Text(file));
      extended.push(text, add(SourceFile.FileName(file).AsString()), add(SourceFile.PathKey(file).$value),
        file.value.LanguageVariant, file.value.ScriptKind, references(file.value.ReferencedFiles),
        references(file.value.TypeReferenceDirectives), references(file.value.LibReferenceDirectives),
        absent, absent, absent, 0, 0, text, absent, absent, absent, absent, absent, absent);
    } else if (type === kind.KindTemplateHead || type === kind.KindTemplateMiddle || type === kind.KindTemplateTail) {
      budget.reserveExtendedWords(3);
      const template = (type === kind.KindTemplateHead ? Node.AsTemplateHead(node)
        : type === kind.KindTemplateMiddle ? Node.AsTemplateMiddle(node) : Node.AsTemplateTail(node))?.TemplateLiteralLikeNodeBase;
      if (!template) throw new TargetAstEncodingError("Missing template segment");
      extended.push(add(template.LiteralLikeNodeBase.Text), add(template.RawText), template.TemplateFlags);
    } else {
      budget.reserveExtendedWords(2);
      extended.push(add(Node.Text(node)), literalFlags(node));
    }
    return offset;
  }
  function data(node: NodeRef) {
    const type = getNodeDataType(node);
    const flags = type | getNodeCommonData(node);
    switch (type) {
      case wire.NodeDataTypeChildren: return (flags | getChildrenPropertyMask(node)) >>> 0;
      case wire.NodeDataTypeString: return (flags | add(Node.Text(node))) >>> 0;
      case wire.NodeDataTypeExtendedData: return (flags | extend(node)) >>> 0;
      default: throw new TargetAstEncodingError("Unsupported node data");
    }
  }
  function finish(rows: number[]) {
    const stringStart = wire.HeaderSize$int + offsets.length * 4;
    const extendedStart = stringStart + length;
    const structuredStart = extendedStart + extended.length * 4;
    const nodesStart = structuredStart + structured.length;
    const size = nodesStart + rows.length * 4;
    budget.requireEncodedBytes(size);
    const result = new Uint8Array(size);
    const view = new DataView(result.buffer);
    function word(at: number, value: number) {
      requireUint32(value, "printer wire field");
      view.setUint32(at, value, true);
    }
    if (wire.ProtocolVersion !== 10) throw new TargetAstEncodingError("Unsupported printer protocol");
    word(0, wire.ProtocolVersion << 24);
    word(wire.HeaderOffsetStringOffsets$int, wire.HeaderSize$int);
    word(wire.HeaderOffsetStringData$int, stringStart);
    word(wire.HeaderOffsetExtendedData$int, extendedStart);
    word(wire.HeaderOffsetExtendedData$int + 4, structuredStart);
    word(wire.HeaderOffsetNodes$int, nodesStart);
    offsets.forEach((value, index) => word(wire.HeaderSize$int + index * 4, value));
    let cursor = stringStart;
    for (const text of strings) {
      const size = Number(text.sourceLength());
      for (let index = 0; index < size; index++) result[cursor++] = text.read(index);
    }
    extended.forEach((value, index) => word(extendedStart + index * 4, value));
    result.set(structured, structuredStart);
    rows.forEach((value, index) => word(nodesStart + index * 4, value));
    return result;
  }
  return { position, data, finish };
}

function literalFlags(node: NodeRef) {
  switch (node.value.Kind) {
    case kind.KindStringLiteral: return Node.AsStringLiteral(node)?.value.LiteralExpressionBase.LiteralLikeNodeBase.TokenFlags ?? 0;
    case kind.KindNumericLiteral: return Node.AsNumericLiteral(node)?.value.LiteralExpressionBase.LiteralLikeNodeBase.TokenFlags ?? 0;
    case kind.KindBigIntLiteral: return Node.AsBigIntLiteral(node)?.LiteralExpressionBase.LiteralLikeNodeBase.TokenFlags ?? 0;
    case kind.KindRegularExpressionLiteral: return Node.AsRegularExpressionLiteral(node)?.LiteralExpressionBase.LiteralLikeNodeBase.TokenFlags ?? 0;
    case kind.KindNoSubstitutionTemplateLiteral: return Node.AsNoSubstitutionTemplateLiteral(node)?.TemplateLiteralLikeNodeBase.TemplateFlags ?? 0;
    default: throw new TargetAstEncodingError("Missing printer data for literal");
  }
}

function requireUint32(value: number, subject: string) {
  if (!Number.isInteger(value) || value < 0 || value > 0xffff_ffff) {
    throw new TargetAstEncodingError(subject + " exceeds uint32 range");
  }
}

function appendArrayHeader(
  destination: number[],
  length: number,
  budget: TargetAstResourceBudget,
): void {
  requireUint32(length, "structured array length");
  if (length <= 0x0f) {
    appendStructuredBytes(destination, budget, 0x90 | length);
  } else if (length <= 0xffff) {
    appendSizedValue(destination, budget, 0xdc, length, 2);
  } else {
    appendSizedValue(destination, budget, 0xdd, length, 4);
  }
}

function appendMessagePackUint(
  destination: number[],
  value: number,
  budget: TargetAstResourceBudget,
): void {
  requireUint32(value, "structured unsigned integer");
  if (value <= 0x7f) {
    appendStructuredBytes(destination, budget, value);
  } else if (value <= 0xff) {
    appendStructuredBytes(destination, budget, 0xcc, value);
  } else if (value <= 0xffff) {
    appendSizedValue(destination, budget, 0xcd, value, 2);
  } else {
    appendSizedValue(destination, budget, 0xce, value, 4);
  }
}

function appendMessagePackString(
  destination: number[],
  value: GoString,
  budget: TargetAstResourceBudget,
): void {
  const length = Number(value.sourceLength());
  requireUint32(length, "structured string byte length");
  if (length <= 0x1f) {
    appendStructuredBytes(destination, budget, 0xa0 | length);
  } else if (length <= 0xff) {
    appendStructuredBytes(destination, budget, 0xd9, length);
  } else if (length <= 0xffff) {
    appendSizedValue(destination, budget, 0xda, length, 2);
  } else {
    appendSizedValue(destination, budget, 0xdb, length, 4);
  }
  budget.reserveStructuredBytes(length);
  for (let index = 0; index < length; index++) {
    destination.push(value.read(index));
  }
}

function appendSizedValue(
  destination: number[],
  budget: TargetAstResourceBudget,
  tag: number,
  value: number,
  width: 2 | 4,
): void {
  budget.reserveStructuredBytes(width + 1);
  destination.push(tag);
  for (let shift = 8 * (width - 1); shift >= 0; shift -= 8) {
    destination.push((value >>> shift) & 0xff);
  }
}

function appendStructuredBytes(
  destination: number[],
  budget: TargetAstResourceBudget,
  ...bytes: readonly number[]
): void {
  budget.reserveStructuredBytes(bytes.length);
  for (const byte of bytes) {
    if (!Number.isInteger(byte) || byte < 0 || byte > 0xff) {
      throw new TargetAstEncodingError(
        "structured target AST data contains a non-byte value",
      );
    }
    destination.push(byte);
  }
}
