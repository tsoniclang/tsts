import { toHostString } from "@gotots/gostdlib/internal/portable/utf8/codec.js";
import { propertyLocation, type Location } from "@tsonic/typescript-runtime";
import type { RuntimeSlice } from "@gotots/runtime/slice.js";
import { Node, SourceFile, Visitor } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";
import * as syntax from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast_generated.js";
import { GetSourceFileOfNode, SkipParentheses } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/utilities.js";
import { PositionMap } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/positionmap.js";
import { GetTokenPosOfNode } from "../modules/github.com/microsoft/!type!script/tsc/internal/scanner/scanner.js";
import type { AstReader, Node as PublicNode } from "./api.js";

export type NodeRef = Location<Node>;
export type FileRef = Location<SourceFile>;

export function scope<Internal extends { value: object }, Public extends object>(description: string) {
  const issued = new WeakMap<object, Internal>();
  function owns(reference: object): reference is Public {
    return issued.has(reference);
  }
  function publish(location: Internal): Public {
    const reference = location.value;
    issued.set(reference, location);
    if (!owns(reference)) throw new Error("Failed to register compiler reference");
    return reference;
  }
  function require(reference: Public): Internal {
    const location = issued.get(reference);
    if (!location) throw new TypeError("Expected an exact " + description + " from this program");
    return location;
  }
  return { publish, require, owns };
}

export function collect<Value>(list: RuntimeSlice<Value | undefined>): Value[] {
  const result: Value[] = [];
  for (let index = 0; index < list.length; index++) {
    const item = list.get(index);
    if (item === undefined) throw new Error("Missing compiler list entry");
    result.push(item);
  }
  return result;
}

export function fileNode(file: FileRef): NodeRef {
  return propertyLocation(SourceFile.$prefix(file).value.NodeDefault, "Node");
}

export function syntaxReader() {
  const nodes = scope<NodeRef, PublicNode>("syntax node");
  const files = scope<NodeRef, PublicNode>("source file");
  function position(file: FileRef, offset: number) {
    return PositionMap.UTF8ToUTF16(SourceFile.GetPositionMap(file), offset);
  }
  function root(file: FileRef) {
    const node = fileNode(file);
    nodes.publish(node);
    return files.publish(node);
  }
  function sourceFile(file: PublicNode): FileRef {
    const source = Node.AsSourceFile(files.require(file));
    if (!source) throw new Error("Missing compiler source");
    return source;
  }
  function predicate(test: (node: NodeRef) => boolean) {
    return (node: PublicNode | undefined) => node !== undefined && test(nodes.require(node));
  }
  const ast: AstReader = {
    is: {
      IsIdentifier: predicate(syntax.IsIdentifier),
      IsVariableDeclaration: predicate(syntax.IsVariableDeclaration),
      IsCallExpression: predicate(syntax.IsCallExpression),
      IsPropertyAccessExpression: predicate(syntax.IsPropertyAccessExpression),
      IsElementAccessExpression: predicate(syntax.IsElementAccessExpression),
      IsNonNullExpression: predicate(syntax.IsNonNullExpression),
      IsSatisfiesExpression: predicate(syntax.IsSatisfiesExpression),
      IsTypeQueryNode: predicate(syntax.IsTypeQueryNode),
      IsTypeOfExpression: predicate(syntax.IsTypeOfExpression),
      IsThrowStatement: predicate(syntax.IsThrowStatement),
      IsStringLiteral: predicate(syntax.IsStringLiteral),
      IsTypeReferenceNode: predicate(syntax.IsTypeReferenceNode),
      IsImportTypeNode: predicate(syntax.IsImportTypeNode),
    },
    parent(node) {
      const parent = nodes.require(node).value.Parent;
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
      if (!input) return { kind: "unavailable" };
      const node = nodes.require(input);
      const file = GetSourceFileOfNode(node);
      if (!file || Node.Pos(node) < 0) return { kind: "unavailable" };
      const start = GetTokenPosOfNode(node, file, false);
      return { kind: "authored", start: position(file, start), end: position(file, Node.End(node)) };
    },
  };
  Object.freeze(ast.is);
  return { ast: Object.freeze(ast), nodes, files, root, position };
}
