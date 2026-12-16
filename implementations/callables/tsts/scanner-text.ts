import { GoPanic } from "@gotots/runtime/panic.js";
import type { gostring } from "@gotots/runtime/scalars.js";
import { loadPointer } from "@tsonic/core/lang.js";
import type { Pointer } from "@tsonic/core/types.js";
import { type Kind, KindUnknown } from "../../modules/github.com/microsoft/!type!script/tsc/internal/ast/kind_generated.js";
import {
  TokenFlagsPrecedingJSDocWithDeprecated as deprecated,
  TokenFlagsPrecedingJSDocWithSeeOrLink as reference,
} from "../../modules/github.com/microsoft/!type!script/tsc/internal/ast/tokenflags.js";
import {
  type Scanner,
  keywordHash,
  keywordHashMultiplier$uint32,
  maxKeywordLength$int,
  minKeywordLength$int,
} from "../../modules/github.com/microsoft/!type!script/tsc/internal/scanner/scanner.js";
import { $state } from "../../packages/github.com/microsoft/!type!script/tsc/internal/scanner/state.js";

/** @go github.com/microsoft/TypeScript/tsc/internal/scanner#lookupKeyword */
export function lookupKeyword(word: gostring): Kind {
  const length = word.sourceLength();
  if (length < minKeywordLength$int || length > maxKeywordLength$int) return KindUnknown;
  const first = word.read(0);
  if (first < 97 || first > 122) return KindUnknown;
  const entry = $state.keywordTable.get(keywordHash(word, keywordHashMultiplier$uint32));
  return entry.text.equals(word) ? entry.kind : KindUnknown;
}

function hasTag(bytes: string, start: number, name: string): boolean {
  if (!bytes.startsWith(name, start)) return false;
  const end = start + name.length;
  if (end === bytes.length) return true;
  const next = bytes.charCodeAt(end);
  return next === 32 || next === 9 || next === 10 || next === 13 || next === 125 || next === 42;
}

/** @go github.com/microsoft/TypeScript/tsc/internal/scanner#(*Scanner).scanJSDocCommentForTags */
export function scanJSDocCommentForTags(receiver: Pointer<Scanner> | undefined, comment: gostring): void {
  const bytes = comment.text();
  let at = bytes.indexOf("@");
  if (at < 0) return;
  const state = loadPointer(receiver ?? GoPanic.nilPointer()).ScannerState;
  while (at >= 0) {
    const start = at + 1;
    if ((state.tokenFlags & deprecated) === 0 && hasTag(bytes, start, "deprecated")) {
      state.tokenFlags |= deprecated;
    }
    if ((state.tokenFlags & reference) === 0 && (
      hasTag(bytes, start, "see") || hasTag(bytes, start, "link") ||
      hasTag(bytes, start, "linkcode") || hasTag(bytes, start, "linkplain")
    )) {
      state.tokenFlags |= reference;
    }
    if ((state.tokenFlags & (deprecated | reference)) === (deprecated | reference)) return;
    at = bytes.indexOf("@", start);
  }
}
