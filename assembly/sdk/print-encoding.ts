import { propertyLocation, type Location } from "@tsonic/typescript-runtime";
import { Node, NodeList } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";
import { NewNodeVisitor, NodeVisitorHooks } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/visitor.js";
import { NodeSize$int, NodeOffsetNext$int, SyntaxKindNodeList, visitChildrenInEncodingOrder } from "../modules/github.com/microsoft/!type!script/tsc/internal/api/encoder/encoder.js";
import type { FileRef, NodeRef } from "./syntax.js";
import { defaultTargetAstEncodingLimits, TargetAstEncodingError, TargetAstResourceBudget } from "./print-budget.js";
import { printData } from "./print-data.js";

type Child = { kind: "node"; node: NodeRef } | { kind: "list"; list: Location<NodeList> };
type Frame = {
  item: Child;
  row: number;
  previous: number;
  children: readonly Child[];
  next: number;
};

export function encodeFile(root: NodeRef, file: FileRef, limits = defaultTargetAstEncodingLimits) {
  const budget = new TargetAstResourceBudget(limits);
  budget.reserveNodeRows(1);
  const { position, data, finish } = printData(file, budget);
  const width = NodeSize$int / 4;
  const rows: number[] = Array(width).fill(0);
  const stack: Frame[] = [];
  const active = new Set<object>();
  let children: Child[] = [];
  const hooks = NodeVisitorHooks.$zero();
  hooks.VisitNodes = list => {
    if (list) children.push({ kind: "list", list });
    return list;
  };
  hooks.VisitModifiers = modifiers => {
    if (modifiers && modifiers.value.NodeList.Nodes.length) {
      children.push({ kind: "list", list: propertyLocation(modifiers.value, "NodeList") });
    }
    return modifiers;
  };
  const visitor = NewNodeVisitor(node => {
    if (node) children.push({ kind: "node", node });
    return node;
  }, undefined, hooks);

  function enter(item: Child, parent?: Frame) {
    budget.requireDepth(stack.length + 1);
    budget.reserveNodeRows(1);
    const row = rows.length / width;
    if (parent) {
      if (parent.previous) rows[parent.previous * width + NodeOffsetNext$int / 4] = row;
      parent.previous = row;
    }
    children = [];
    if (item.kind === "node") {
      const node = item.node;
      if (active.has(node.value)) throw new TargetAstEncodingError("Cycle in target AST");
      active.add(node.value);
      rows.push(node.value.Kind, position(Node.Pos(node)), position(Node.End(node)), 0,
        parent?.row ?? 0, data(node), node.value.Flags);
      visitChildrenInEncodingOrder(visitor, node);
    } else {
      const list = item.list;
      rows.push(SyntaxKindNodeList, position(NodeList.Pos(list)), position(NodeList.End(list)),
        0, parent?.row ?? 0, list.value.Nodes.length, Number(NodeList.HasTrailingComma(list)));
    }
    stack.push({ item, row, previous: 0, children, next: 0 });
  }

  enter({ kind: "node", node: root });
  for (let frame = stack.at(-1); frame; frame = stack.at(-1)) {
    if (frame.item.kind === "node") {
      const child = frame.children[frame.next++];
      if (child) {
        enter(child, frame);
        continue;
      }
      active.delete(frame.item.node.value);
    } else {
      const list = frame.item.list.value.Nodes;
      if (frame.next < list.length) {
        const node = list.get(frame.next++);
        if (!node) throw new TargetAstEncodingError("Missing target list entry");
        enter({ kind: "node", node }, frame);
        continue;
      }
    }
    stack.pop();
  }
  return finish(rows);
}
