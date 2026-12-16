import { GoPanic } from "@gotots/runtime/panic.js";
import type { bool, int, int32 } from "@gotots/runtime/scalars.js";
import { RuntimeSlice } from "@gotots/runtime/slice.js";
import { goStringEncodeRune } from "@gotots/runtime/string.js";
import { GoString } from "@gotots/runtime/string-value.js";
import { loadPointer } from "@tsonic/core/lang.js";
import type { Pointer } from "@tsonic/core/types.js";
import {
  type Kind, KindUnknown, KindEndOfFile, KindPrivateIdentifier, KindStringLiteral,
  KindSingleLineCommentTrivia, KindMultiLineCommentTrivia, KindWhitespaceTrivia,
  KindNewLineTrivia, KindConflictMarkerTrivia, KindNonTextFileMarkerTrivia,
  KindOpenParenToken, KindCloseParenToken, KindOpenBraceToken, KindCloseBraceToken,
  KindOpenBracketToken, KindCloseBracketToken, KindColonToken, KindCommaToken,
  KindSemicolonToken, KindTildeToken, KindAtToken, KindDotToken, KindDotDotDotToken,
  KindExclamationToken, KindExclamationEqualsToken, KindExclamationEqualsEqualsToken,
  KindPercentToken, KindPercentEqualsToken, KindCaretToken, KindCaretEqualsToken,
  KindSlashToken, KindSlashEqualsToken, KindPlusToken, KindPlusPlusToken, KindPlusEqualsToken,
  KindMinusToken, KindMinusMinusToken, KindMinusEqualsToken,
  KindAsteriskToken, KindAsteriskEqualsToken, KindAsteriskAsteriskToken, KindAsteriskAsteriskEqualsToken,
  KindAmpersandToken, KindAmpersandEqualsToken, KindAmpersandAmpersandToken, KindAmpersandAmpersandEqualsToken,
  KindBarToken, KindBarEqualsToken, KindBarBarToken, KindBarBarEqualsToken,
  KindLessThanToken, KindLessThanEqualsToken, KindLessThanLessThanToken, KindLessThanLessThanEqualsToken,
  KindLessThanSlashToken, KindGreaterThanToken, KindEqualsToken, KindEqualsGreaterThanToken,
  KindEqualsEqualsToken, KindEqualsEqualsEqualsToken, KindQuestionToken, KindQuestionDotToken,
  KindQuestionQuestionToken, KindQuestionQuestionEqualsToken,
} from "../../modules/github.com/microsoft/!type!script/tsc/internal/ast/kind_generated.js";
import {
  TokenFlagsNone, TokenFlagsPrecedingLineBreak, TokenFlagsPrecedingJSDocComment,
  TokenFlagsPrecedingJSDocLeadingAsterisks, TokenFlagsUnterminated,
  TokenFlagsHexSpecifier, TokenFlagsOctalSpecifier, TokenFlagsBinarySpecifier,
} from "../../modules/github.com/microsoft/!type!script/tsc/internal/ast/tokenflags.js";
import {
  Scanner, type ScannerState, GetIdentifierToken, IsIdentifierStart, IsIdentifierPartEx,
  type identifierVariant, identifierVariantStandard, identifierVariantJSX, identifierVariantRegExpGroupName,
  isConflictMarkerTrivia, scanConflictMarkerTrivia,
} from "../../modules/github.com/microsoft/!type!script/tsc/internal/scanner/scanner.js";
import { IsDigit, IsLineBreak, IsWhiteSpaceSingleLine } from "../../modules/github.com/microsoft/!type!script/tsc/internal/stringutil/util.js";
import { LanguageVariantStandard, LanguageVariantJSX } from "../../packages/github.com/microsoft/!type!script/tsc/internal/core/package.js";
import { $state as diagnostics } from "../../packages/github.com/microsoft/!type!script/tsc/internal/diagnostics/package.js";
import type { $goInterface$Interface_void as DiagnosticArgument } from "../../support/interface-contracts.js";
import { $goMap$MapOf_string_To_string as StringMap } from "../../support/maps.js";

type Reader = Pointer<Scanner>;

function identifierStart(byte: int32): bool {
  const lower = byte | 32;
  return (lower >= 97 && lower <= 122) || byte === 95 || byte === 36;
}

/** @go github.com/microsoft/TypeScript/tsc/internal/scanner#(*Scanner).scanIdentifier */
export function scanIdentifier(receiver: Reader | undefined, prefix: int, variant: identifierVariant): bool {
  const reader = receiver ?? GoPanic.nilPointer();
  const scanner = loadPointer(reader);
  const state = scanner.ScannerState;
  const start = state.pos;
  state.pos += prefix;
  const first = state.pos;
  const text = scanner.text;
  const end = scanner.end;
  if (first < end && identifierStart(text.read(first)) && variant !== identifierVariantJSX) {
    state.pos++;
    if (state.pos < 0 || end > text.sourceLength()) GoPanic.raiseRuntime("Go string slice bounds out of range");
    let cursor = state.pos;
    let byte = -1;
    while (cursor < end) {
      byte = text.read(cursor);
      if (!identifierStart(byte) && (byte < 48 || byte > 57)) break;
      cursor++;
    }
    if (byte < 128 && byte !== 92) {
      state.pos = cursor;
      state.tokenValue = text.slice(start, cursor);
      return true;
    }
    state.pos = first;
  }
  let [code, size] = Scanner.charAndSize(reader);
  if (IsIdentifierStart(code)) {
    const language = variant === identifierVariantJSX ? LanguageVariantJSX : LanguageVariantStandard;
    do {
      state.pos += size;
      [code, size] = Scanner.charAndSize(reader);
    } while (IsIdentifierPartEx(code, language));
    state.tokenValue = text.slice(start, state.pos);
    if (code === 92) {
      const tail = Scanner.scanIdentifierParts(reader, variant);
      state.tokenValue = GoString.fromText(state.tokenValue.text() + tail.text());
    }
    return true;
  }
  if (code !== 92) return false;
  const [escaped, valid] = Scanner.scanIdentifierEscape(reader, IsIdentifierStart, variant === identifierVariantRegExpGroupName);
  if (!valid) return false;
  const head = text.slice(start, first).text() + goStringEncodeRune(escaped);
  state.tokenValue = GoString.fromText(head + Scanner.scanIdentifierParts(reader, variant).text());
  return true;
}

function consume(state: ScannerState, kind: Kind, width: int = 1): Kind {
  state.pos += width;
  state.token = kind;
  return kind;
}

function whitespace(reader: Reader, state: ScannerState): Kind {
  for (;;) {
    const [code, size] = Scanner.charAndSize(reader);
    if (!IsWhiteSpaceSingleLine(code)) return state.token = KindWhitespaceTrivia;
    state.pos += size;
  }
}

function comment(reader: Reader, multiline: bool): Kind | undefined {
  const scanner = loadPointer(reader);
  const state = scanner.ScannerState;
  state.pos += 2;
  const jsDoc = multiline && Scanner.char(reader) === 42 && Scanner.charAt(reader, 1) !== 47;
  let lineStart = state.tokenStart;
  let closed = false;
  for (;;) {
    while (state.pos < scanner.end) {
      const byte = scanner.text.read(state.pos);
      if (byte >= 128 || byte === 10 || byte === 13 || (multiline && byte === 42)) break;
      state.pos++;
    }
    const [code, size] = Scanner.charAndSize(reader);
    if (size === 0 || (!multiline && IsLineBreak(code))) break;
    if (multiline && code === 42 && Scanner.charAt(reader, 1) === 47) {
      state.pos += 2;
      closed = true;
      break;
    }
    state.pos += size;
    if (IsLineBreak(code)) {
      lineStart = state.pos;
      state.tokenFlags |= TokenFlagsPrecedingLineBreak;
    }
  }
  if (jsDoc) {
    state.tokenFlags |= TokenFlagsPrecedingJSDocComment;
    Scanner.scanJSDocCommentForTags(reader, scanner.text.slice(state.tokenStart, state.pos));
  }
  Scanner.processCommentDirective(reader, lineStart, state.pos, multiline);
  if (multiline && !closed) Scanner.scanner$error(reader, diagnostics.Asterisk_Slash_expected);
  if (scanner.skipTrivia) return undefined;
  if (multiline && !closed) state.tokenFlags |= TokenFlagsUnterminated;
  return multiline ? KindMultiLineCommentTrivia : KindSingleLineCommentTrivia;
}

function leadingZero(reader: Reader): Kind {
  const scanner = loadPointer(reader);
  const state = scanner.ScannerState;
  const start = state.pos;
  const prefix = Scanner.charAt(reader, 1) | 32;
  if (prefix === 120) {
    state.pos += 2;
    let digits = Scanner.scanHexDigits(reader, 1, true, true);
    if (digits.equals(GoString.empty)) {
      Scanner.scanner$error(reader, diagnostics.Hexadecimal_digit_expected);
      digits = GoString.fromText("0");
    }
    if (scanner.hexNumberCache.isNil()) scanner.hexNumberCache = StringMap.make(0, []);
    const [value, present] = scanner.hexNumberCache.lookupOk(digits);
    if (present) {
      state.tokenValue = value;
    } else {
      const raw = scanner.text.slice(start, state.pos);
      state.tokenValue = raw.sourceLength() >= 2 && raw.read(0) === 48 && raw.read(1) === 120 && raw.slice(2).equals(digits)
        ? raw : GoString.fromText("0x" + digits.text());
      scanner.hexNumberCache.store(digits, state.tokenValue);
    }
    state.tokenFlags |= TokenFlagsHexSpecifier;
  } else if (prefix === 98 || prefix === 111) {
    state.pos += 2;
    const binary = prefix === 98;
    let digits = Scanner.scanBinaryOrOctalDigits(reader, binary ? 2 : 8);
    if (digits.equals(GoString.empty)) {
      Scanner.scanner$error(reader, binary ? diagnostics.Binary_digit_expected : diagnostics.Octal_digit_expected);
      digits = GoString.fromText("0");
    }
    state.tokenValue = GoString.fromText((binary ? "0b" : "0o") + digits.text());
    state.tokenFlags |= binary ? TokenFlagsBinarySpecifier : TokenFlagsOctalSpecifier;
  } else {
    return Scanner.scanner$scanNumber(reader);
  }
  return Scanner.scanBigIntSuffix(reader);
}

function operator(reader: Reader, state: ScannerState, byte: int32, next: int32, single: Kind, equal: Kind, twice: Kind, twiceEqual: Kind): Kind {
  if (next === 61) return consume(state, equal, 2);
  if (next !== byte) return consume(state, single);
  return Scanner.charAt(reader, 2) === 61 ? consume(state, twiceEqual, 3) : consume(state, twice, 2);
}

function hash(reader: Reader, state: ScannerState): Kind | undefined {
  if (Scanner.charAt(reader, 1) === 33) {
    if (state.pos !== 0) {
      Scanner.errorAt(reader, diagnostics.X_can_only_be_used_at_the_start_of_a_file, state.pos, 2, RuntimeSlice.nil<DiagnosticArgument | undefined>());
      return consume(state, KindUnknown, 2);
    }
    state.pos += 2;
    for (;;) {
      const [code, size] = Scanner.charAndSize(reader);
      if (size === 0 || IsLineBreak(code)) return undefined;
      state.pos += size;
    }
  }
  if (!scanIdentifier(reader, 1, identifierVariantStandard)) {
    Scanner.errorAt(reader, diagnostics.Invalid_character, state.pos - 1, 1, RuntimeSlice.nil<DiagnosticArgument | undefined>());
    state.tokenValue = GoString.fromText("#");
  }
  return state.token = KindPrivateIdentifier;
}

/** @go github.com/microsoft/TypeScript/tsc/internal/scanner#(*Scanner).Scan */
export function scan(receiver: Reader | undefined): Kind {
  const reader = receiver ?? GoPanic.nilPointer();
  const scanner = loadPointer(reader);
  const state = scanner.ScannerState;
  state.fullStartPos = state.pos;
  state.tokenFlags = TokenFlagsNone;
  for (;;) {
    const byte = state.pos < scanner.end ? scanner.text.read(state.pos) : -1;
    state.tokenStart = state.pos;
    switch (byte) {
      case -1: return state.token = KindEndOfFile;
      case 9: case 11: case 12: case 32:
        state.pos++;
        if (scanner.skipTrivia) continue;
        return whitespace(reader, state);
      case 10: case 13:
        state.tokenFlags |= TokenFlagsPrecedingLineBreak;
        if (!scanner.skipTrivia) {
          return consume(state, KindNewLineTrivia, byte === 13 && Scanner.charAt(reader, 1) === 10 ? 2 : 1);
        }
        state.pos++;
        while (state.pos < scanner.end) {
          const next = scanner.text.read(state.pos);
          if (next !== 32 && (next < 9 || next > 13)) break;
          state.pos++;
        }
        continue;
      case 40: return consume(state, KindOpenParenToken);
      case 41: return consume(state, KindCloseParenToken);
      case 44: return consume(state, KindCommaToken);
      case 58: return consume(state, KindColonToken);
      case 59: return consume(state, KindSemicolonToken);
      case 64: return consume(state, KindAtToken);
      case 91: return consume(state, KindOpenBracketToken);
      case 93: return consume(state, KindCloseBracketToken);
      case 123: return consume(state, KindOpenBraceToken);
      case 125: return consume(state, KindCloseBraceToken);
      case 126: return consume(state, KindTildeToken);
      case 34: case 39:
        state.tokenValue = Scanner.scanString(reader, false);
        return state.token = KindStringLiteral;
      case 96: return state.token = Scanner.scanTemplateAndSetTokenValue(reader, false);
      case 35: {
        const token = hash(reader, state);
        if (token === undefined) continue;
        return token;
      }
      case 47: {
        const next = Scanner.charAt(reader, 1);
        if (next !== 42 && next !== 47) {
          return next === 61 ? consume(state, KindSlashEqualsToken, 2) : consume(state, KindSlashToken);
        }
        const token = comment(reader, next === 42);
        if (token === undefined) continue;
        return state.token = token;
      }
      case 48: return state.token = leadingZero(reader);
      case 49: case 50: case 51: case 52: case 53: case 54: case 55: case 56: case 57:
        return state.token = Scanner.scanner$scanNumber(reader);
      case 46: {
        const next = Scanner.charAt(reader, 1);
        if (IsDigit(next)) return state.token = Scanner.scanner$scanNumber(reader);
        if (next === 46 && Scanner.charAt(reader, 2) === 46) return consume(state, KindDotDotDotToken, 3);
        return consume(state, KindDotToken);
      }
      case 33:
        if (Scanner.charAt(reader, 1) !== 61) return consume(state, KindExclamationToken);
        return Scanner.charAt(reader, 2) === 61
          ? consume(state, KindExclamationEqualsEqualsToken, 3) : consume(state, KindExclamationEqualsToken, 2);
      case 37:
        return Scanner.charAt(reader, 1) === 61 ? consume(state, KindPercentEqualsToken, 2) : consume(state, KindPercentToken);
      case 94:
        return Scanner.charAt(reader, 1) === 61 ? consume(state, KindCaretEqualsToken, 2) : consume(state, KindCaretToken);
      case 38:
        return operator(reader, state, byte, Scanner.charAt(reader, 1), KindAmpersandToken, KindAmpersandEqualsToken, KindAmpersandAmpersandToken, KindAmpersandAmpersandEqualsToken);
      case 42: {
        const next = Scanner.charAt(reader, 1);
        if (next === 61) return consume(state, KindAsteriskEqualsToken, 2);
        if (next === 42) return Scanner.charAt(reader, 2) === 61
          ? consume(state, KindAsteriskAsteriskEqualsToken, 3) : consume(state, KindAsteriskAsteriskToken, 2);
        state.pos++;
        if (state.skipJSDocLeadingAsterisks !== 0 &&
          (state.tokenFlags & TokenFlagsPrecedingJSDocLeadingAsterisks) === 0 &&
          (state.tokenFlags & TokenFlagsPrecedingLineBreak) !== 0) {
          state.tokenFlags |= TokenFlagsPrecedingJSDocLeadingAsterisks;
          continue;
        }
        return state.token = KindAsteriskToken;
      }
      case 43: {
        const next = Scanner.charAt(reader, 1);
        if (next === 61) return consume(state, KindPlusEqualsToken, 2);
        return next === 43 ? consume(state, KindPlusPlusToken, 2) : consume(state, KindPlusToken);
      }
      case 45: {
        const next = Scanner.charAt(reader, 1);
        if (next === 61) return consume(state, KindMinusEqualsToken, 2);
        return next === 45 ? consume(state, KindMinusMinusToken, 2) : consume(state, KindMinusToken);
      }
      case 63: {
        const next = Scanner.charAt(reader, 1);
        if (next === 46 && !IsDigit(Scanner.charAt(reader, 2))) return consume(state, KindQuestionDotToken, 2);
        if (next !== 63) return consume(state, KindQuestionToken);
        return Scanner.charAt(reader, 2) === 61
          ? consume(state, KindQuestionQuestionEqualsToken, 3) : consume(state, KindQuestionQuestionToken, 2);
      }
      case 60: case 61: case 62: case 124: {
        const next = Scanner.charAt(reader, 1);
        if (next === byte && isConflictMarkerTrivia(scanner.text, state.pos)) {
          state.pos = scanConflictMarkerTrivia(scanner.text, state.pos, (message, pos, length, args) =>
            Scanner.errorAt(reader, message, pos, length, args));
          if (scanner.skipTrivia) continue;
          return state.token = KindConflictMarkerTrivia;
        }
        if (byte === 62) return consume(state, KindGreaterThanToken);
        if (byte === 61) {
          if (next === 62) return consume(state, KindEqualsGreaterThanToken, 2);
          if (next !== 61) return consume(state, KindEqualsToken);
          return Scanner.charAt(reader, 2) === 61
            ? consume(state, KindEqualsEqualsEqualsToken, 3) : consume(state, KindEqualsEqualsToken, 2);
        }
        if (byte === 124) return operator(reader, state, byte, next, KindBarToken, KindBarEqualsToken, KindBarBarToken, KindBarBarEqualsToken);
        if (next === 47 && scanner.languageVariant === LanguageVariantJSX && Scanner.charAt(reader, 2) !== 42) {
          return consume(state, KindLessThanSlashToken, 2);
        }
        return operator(reader, state, byte, next, KindLessThanToken, KindLessThanEqualsToken, KindLessThanLessThanToken, KindLessThanLessThanEqualsToken);
      }
      default: {
        if (scanIdentifier(reader, 0, identifierVariantStandard)) {
          return state.token = GetIdentifierToken(state.tokenValue);
        }
        if (byte !== 92) {
          const [code, size] = Scanner.charAndSize(reader);
          if (code === 0xfffd) {
            Scanner.errorAt(reader, diagnostics.File_appears_to_be_binary, 0, 0, RuntimeSlice.nil<DiagnosticArgument | undefined>());
            state.pos = Number(scanner.text.sourceLength());
            return state.token = KindNonTextFileMarkerTrivia;
          }
          if (IsWhiteSpaceSingleLine(code)) {
            state.pos += size;
            if (scanner.skipTrivia) continue;
            return whitespace(reader, state);
          }
          if (IsLineBreak(code)) {
            state.tokenFlags |= TokenFlagsPrecedingLineBreak;
            state.pos += size;
            continue;
          }
        }
        Scanner.scanInvalidCharacter(reader);
        return state.token;
      }
    }
  }
}
