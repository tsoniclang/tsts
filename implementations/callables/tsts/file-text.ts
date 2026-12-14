import { fromHostString } from "@gotots/gostdlib/internal/portable/utf8/codec.js";
import type { bool, gostring } from "@gotots/runtime/scalars.js";
import { GoString } from "@gotots/runtime/string-value.js";

/** @go github.com/microsoft/TypeScript/tsc/internal/vfs/internal#decodeBytes */
export function decodeBytes(source: gostring): [gostring, bool] {
  const bytes = source.text();
  const littleEndian = bytes.startsWith("\xff\xfe");
  if (littleEndian || bytes.startsWith("\xfe\xff")) {
    let text = "";
    for (let index = 2; index + 1 < bytes.length; index += 2) {
      const first = bytes.charCodeAt(index);
      const second = bytes.charCodeAt(index + 1);
      text += String.fromCharCode(littleEndian ? first | (second << 8) : (first << 8) | second);
    }
    return [fromHostString(text), true];
  }
  return [GoString.fromText(bytes.startsWith("\xef\xbb\xbf") ? bytes.slice(3) : bytes), true];
}
