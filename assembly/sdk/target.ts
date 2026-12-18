import { targetFactory } from "./factory-scope.js";
import { NewNodeFactory, Node, NodeFactoryHooks } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";
import { IsSourceFile } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast_generated.js";
import { GetSourceFileOfNode } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/utilities.js";
import { NewNodeVisitor, NodeVisitor, NodeVisitorHooks } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/visitor.js";
import type { CheckedSourceProgram, Node as PublicNode, SourceFile } from "./api.js";
import type { TargetAst } from "./target-api.js";
import { syntaxReader, type NodeRef } from "./syntax.js";
import { encodeFile } from "./print-encoding.js";

type Tree = ReturnType<typeof syntaxReader>;
const checkedTrees = new WeakMap<CheckedSourceProgram, Tree>();

export function registerCheckedTree(program: CheckedSourceProgram, tree: Tree): void {
  checkedTrees.set(program, tree);
}

export const createTargetAst = (program: CheckedSourceProgram): TargetAst => {
  const registered = checkedTrees.get(program);
  if (!registered) throw new TypeError("Expected an exact successfully checked program");
  const source = registered;
  const target = syntaxReader();
  const origins = new WeakMap<PublicNode, NodeRef>();
  const origin = (file: SourceFile) => origins.get(file) ?? source.files.require(file);
  const current = (file: SourceFile) => target.files.owns(file) ? target.files.require(file) : source.files.require(file);
  const api: TargetAst = {
    transform(file, rewrite) {
      const root = current(file);
      const original = origin(file);
      const checked = Node.AsSourceFile(original);
      const owner = root === original ? source : target;
      const factory = NewNodeFactory(NodeFactoryHooks.$zero());
      if (!factory) throw new Error("Missing compiler syntax factory");
      let active = true;
      const publish = (node: NodeRef | undefined) => {
        if (!node) throw new Error("Missing target syntax");
        const result = target.nodes.publish(node);
        origins.set(result, original);
        return result;
      };
      function resolve(output: PublicNode | undefined) {
        if (output === undefined) return undefined;
        const created = origins.get(output);
        if (created) {
          if (created !== original) throw new TypeError("Expected target syntax from this file");
          return target.nodes.require(output);
        }
        const selected = source.nodes.require(output);
        if (GetSourceFileOfNode(selected)?.value !== checked?.value) {
          throw new TypeError("Expected source syntax from this file");
        }
        return selected;
      }
      const make = targetFactory(file, factory, source, target, resolve, publish, () => {
        if (!active) throw new TypeError("Target factory is out of scope");
      });
      const visitor = NewNodeVisitor(visit, factory, NodeVisitorHooks.$zero());
      function visit(node: NodeRef | undefined): NodeRef | undefined {
        if (!node) return undefined;
        const input = owner.nodes.publish(node);
        target.nodes.publish(node);
        const updated = NodeVisitor.VisitEachChild(visitor, node);
        if (!updated) return undefined;
        const output = rewrite(input, updated.value === node.value ? input : publish(updated), make);
        return output === input ? node : resolve(output);
      }
      try {
        const result = NodeVisitor.VisitNode(visitor, root);
        if (!result || !IsSourceFile(result)) throw new TypeError("Expected a source file as transform result");
        if (result.value === root.value) return file;
        publish(result);
        return target.files.publish(result);
      } finally {
        active = false;
      }
    },
    encode(file, limits) {
      const checked = Node.AsSourceFile(origin(file));
      if (!checked) throw new Error("Missing original source file");
      return encodeFile(current(file), checked, limits);
    },
  };
  return Object.freeze(api);
};
