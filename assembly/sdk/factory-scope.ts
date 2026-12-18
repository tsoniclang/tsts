import type { Location } from "@tsonic/typescript-runtime";
import { RuntimeSlice } from "@gotots/runtime/slice.js";
import { NodeFactory } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast_generated.js";
import type { Node, TargetFactory, NodeList, ModifierList } from "./api.js";
import type { NodeRef, syntaxReader } from "./syntax.js";
import { factoryMethods } from "./syntax-factory.js";

type Tree = ReturnType<typeof syntaxReader>;

export type FactoryScope = ReturnType<typeof factoryScope>;

function required<Value>(input: Value | undefined, name: string): Value {
  if (input === undefined) throw new TypeError("Missing required " + name);
  return input;
}

function factoryScope(
  factory: Location<NodeFactory>, source: Tree, target: Tree,
  node: (input: Node | undefined) => NodeRef | undefined,
  publish: (output: NodeRef | undefined) => Node, check: () => void,
) {
  return {
    factory, node, publish, check, required, is: target.ast.is,
    list(input: NodeList | undefined) {
      if (!input) return undefined;
      const entry = required(target.lists.lists.get(input) ?? source.lists.lists.get(input), "node list from this tree");
      node(entry.owner);
      return entry.list;
    },
    modifiers(input: ModifierList | undefined) {
      if (!input) return undefined;
      const entry = required(target.lists.modifierLists.get(input) ?? source.lists.modifierLists.get(input),
        "modifier list from this tree");
      node(entry.owner);
      return entry.list;
    },
  };
}

export function targetFactory(
  owner: Node, factory: Location<NodeFactory>, source: Tree, target: Tree,
  node: (input: Node | undefined) => NodeRef | undefined,
  publish: (output: NodeRef | undefined) => Node, check: () => void,
): TargetFactory {
  const scope = factoryScope(factory, source, target, node, publish, check);
  function entries(input: readonly Node[]) {
    check();
    const items: NodeRef[] = [];
    for (const child of input) items.push(required(node(child), "list entry"));
    return RuntimeSlice.literal<NodeRef | undefined>(items);
  }
  return Object.freeze({
    ...factoryMethods(scope),
    ast: target.ast,
    createNodeList(input: readonly Node[]) {
      return required(target.lists.nodes(owner, NodeFactory.NewNodeList(factory, entries(input))), "node list");
    },
    createModifierList(input: readonly Node[]) {
      return required(target.lists.modifiers(owner, NodeFactory.NewModifierList(factory, entries(input))), "modifier list");
    },
  });
}
