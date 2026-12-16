import { GoPanic } from "@gotots/runtime/panic.js";
import { RuntimeSlice } from "@gotots/runtime/slice.js";
import type { Pointer } from "@tsonic/core/types.js";
import type { Node } from "../../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";
import type { Binder } from "../../modules/github.com/microsoft/!type!script/tsc/internal/binder/binder.js";

type Declaration = Pointer<Node> | undefined;

/** @go github.com/microsoft/TypeScript/tsc/internal/binder#(*Binder).newSingleDeclaration */
export function newSingleDeclaration(receiver: Pointer<Binder> | undefined, declaration: Declaration): RuntimeSlice<Declaration> {
  if (receiver === undefined) GoPanic.nilPointer();
  return RuntimeSlice.literal([declaration]);
}
