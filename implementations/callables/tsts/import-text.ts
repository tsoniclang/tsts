import type { gostring, int } from "@gotots/runtime/scalars.js";

/** @go github.com/microsoft/TypeScript/tsc/internal/ast#findImportOrRequire */
export function findImportOrRequire(text: gostring, start: int): [int, int] {
  if (start >= text.sourceLength()) return [-1, 0];
  const keyword = /import|require/g;
  keyword.lastIndex = Math.max(0, start);
  const match = keyword.exec(text.text());
  return match === null ? [-1, 0] : [match.index, match[0].length];
}
