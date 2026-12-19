import type { Location } from "@tsonic/typescript-runtime";
import type { ModifierList, NodeList } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";
import type { NodeList as PublicList, ModifierList as PublicModifiers } from "./syntax-api.js";
import type { NodeScope } from "./syntax-access.js";
import { collect } from "./references.js";
import type { Node } from "./api.js";

export type SyntaxLists = ReturnType<typeof syntaxLists>;

export function syntaxLists(scope: NodeScope) {
  const lists = new WeakMap<PublicList, { owner: Node; list: Location<NodeList> }>();
  const modifiers = new WeakMap<PublicModifiers, { owner: Node; list: Location<ModifierList> }>();
  function entries(list: NodeList) {
    let result: PublicList["Nodes"] | undefined;
    return () => result ??= Object.freeze(collect(list.Nodes).map(scope.publish));
  }
  return {
    nodes(owner: Node, list: Location<NodeList> | undefined) {
      if (!list) return undefined;
      const read = entries(list.value);
      const view = Object.freeze({ get Nodes() { return read(); } });
      lists.set(view, { owner, list });
      return view;
    },
    modifiers(owner: Node, list: Location<ModifierList> | undefined) {
      if (!list) return undefined;
      const read = entries(list.value.NodeList);
      const view: PublicModifiers = Object.freeze({ modifiers: true, get Nodes() { return read(); } });
      modifiers.set(view, { owner, list });
      return view;
    },
    lists,
    modifierLists: modifiers,
  };
}
