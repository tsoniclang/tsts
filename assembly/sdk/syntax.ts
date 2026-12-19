import { toHostString } from "@gotots/gostdlib/internal/portable/utf8/codec.js";
import { propertyLocation, type Location } from "@tsonic/typescript-runtime";
import { collect, scope, type ReferenceParent } from "./references.js";
import { Node, SourceFile, Visitor } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";
import * as syntax from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast_generated.js";
import { GetSourceFileOfNode, NodeIsSynthesized, SkipParentheses } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/utilities.js";
import { PositionMap } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/positionmap.js";
import { GetTokenPosOfNode } from "../modules/github.com/microsoft/!type!script/tsc/internal/scanner/scanner.js";
import type { AstReader, Node as PublicNode, SourceFile as PublicFile } from "./api.js";
import { syntaxQueries } from "./syntax-access.js";
import { syntaxLists } from "./syntax-lists.js";

export type NodeRef = Location<Node>;
export type FileRef = Location<SourceFile>;



export function fileNode(file: FileRef): NodeRef {
  return propertyLocation(SourceFile.$prefix(file).value.NodeDefault, "Node");
}

export function syntaxReader(input?: {
  readonly nodes: ReferenceParent<NodeRef>;
  readonly files: ReferenceParent<NodeRef>;
}) {
  function identity(node: NodeRef) {
    if (!syntax.IsSourceFile(node)) return node.value;
    const source = Node.AsSourceFile(node);
    if (!source) throw new Error("Missing source file owner");
    return source.value;
  }
  const nodes = scope<NodeRef, PublicNode>("syntax node", identity, input?.nodes);
  const lists = syntaxLists(nodes);
  const files = scope<NodeRef, PublicFile>("source file", identity, input?.files, nodes.pool);
  function position(file: FileRef, offset: number) {
    return PositionMap.UTF8ToUTF16(SourceFile.GetPositionMap(file), offset);
  }
  function enroll(file: FileRef): PublicFile {
    const node = fileNode(file);
    nodes.publish(node);
    return files.publish(node);
  }
  function member(file: FileRef): PublicFile | undefined {
    return files.published(fileNode(file));
  }
  function sourceFile(file: PublicFile): FileRef {
    const source = Node.AsSourceFile(files.require(file));
    if (!source) throw new Error("Missing compiler source");
    return source;
  }
  const ast: AstReader = {
    ownsNode: nodes.owns,
    ...syntaxQueries({ nodes, lists, member, sourceFile }),
    parent(node) {
      const parent = node && nodes.require(node).value.Parent;
      return parent && nodes.publish(parent);
    },
    forEachChild(node, visit) {
      Node.ForEachChild(nodes.require(node), new Visitor(child => {
        if (child) visit(nodes.publish(child));
        return false;
      }));
    },
    statements: node => collect(Node.Statements(nodes.require(node))).map(nodes.publish),
    imports: file => collect(SourceFile.Imports(sourceFile(file))).map(nodes.publish),
    getSourceText: file => toHostString(SourceFile.Text(sourceFile(file))),
    getFileName: file => toHostString(SourceFile.FileName(sourceFile(file)).AsString()),
    isDeclarationFile: file => sourceFile(file).value.IsDeclarationFile,
    typeReferenceName(input) {
      const node = nodes.require(input);
      if (syntax.IsTypeReferenceNode(node)) {
        const name = Node.AsTypeReferenceNode(node)?.value.TypeName;
        return name && nodes.publish(name);
      }
      if (!syntax.IsImportTypeNode(node)) return undefined;
      const imported = Node.AsImportTypeNode(node);
      return imported && !imported.IsTypeOf && imported.Qualifier ? nodes.publish(imported.Qualifier) : undefined;
    },
    typeArguments(input) {
      return collect(Node.TypeArguments(nodes.require(input))).map(nodes.publish);
    },
    callee(input) {
      const node = nodes.require(input);
      if (!syntax.IsCallExpression(node)) return undefined;
      const expression = SkipParentheses(Node.Expression(node));
      return expression && nodes.publish(expression);
    },
    authoredRange(input) {
      if (!input) return { kind: "synthetic" };
      const node = nodes.require(input);
      const file = GetSourceFileOfNode(node);
      if (!file || NodeIsSynthesized(node)) return { kind: "synthetic" };
      const start = GetTokenPosOfNode(node, file, false);
      return { kind: "authored", start: position(file, start), end: position(file, Node.End(node)) };
    },
  };
  Object.freeze(ast.is);
  return { ast: Object.freeze(ast), nodes, files, lists, enroll, member, position };
}
