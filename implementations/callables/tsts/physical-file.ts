import { readDirectoryString } from "@gotots/gostdlib/internal/node/os/directory-string.js";
import { GoPanic } from "@gotots/runtime/panic.js";
import type { bool, gostring } from "@gotots/runtime/scalars.js";
import { GoString } from "@gotots/runtime/string-value.js";
import { addressOf, loadPointer } from "@tsonic/core/lang.js";
import type { Pointer } from "@tsonic/core/types.js";
import { LimitedSemaphore } from "../../modules/github.com/microsoft/!type!script/tsc/internal/core/semaphore.js";
import { IsNetworkPath } from "../../modules/github.com/microsoft/!type!script/tsc/internal/nativepath/network.js";
import type { RootedFilePath } from "../../modules/github.com/microsoft/!type!script/tsc/internal/tspath/rooted_path.js";
import { Common } from "../../modules/github.com/microsoft/!type!script/tsc/internal/vfs/internal/internal.js";
import type { osFS } from "../../modules/github.com/microsoft/!type!script/tsc/internal/vfs/osvfs/os.js";
import { $state } from "../../packages/github.com/microsoft/!type!script/tsc/internal/vfs/osvfs/state.js";
import { decodeBytes } from "./file-text.js";

/** @go github.com/microsoft/TypeScript/tsc/internal/vfs/osvfs#(*osFS).ReadFile */
export function readFile(receiver: Pointer<osFS> | undefined, path: RootedFilePath): [gostring, bool] {
  if (IsNetworkPath(path.AsString())) return [GoString.empty, false];
  const release = LimitedSemaphore.Acquire($state.readSema);
  try {
    const storage = loadPointer(receiver ?? GoPanic.nilPointer());
    const [fileSystem, root, name] = Common.RootAndPath(addressOf(storage.common), path.AsPath());
    if (fileSystem === undefined) return [GoString.empty, false];
    const bytes = readDirectoryString(root.AsString(), name);
    return bytes === undefined ? [GoString.empty, false] : decodeBytes(bytes);
  } finally {
    (release ?? GoPanic.raiseRuntime("call of nil function"))();
  }
}
