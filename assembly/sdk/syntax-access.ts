import { toHostString } from "@gotots/gostdlib/internal/portable/utf8/codec.js";
import type { RuntimeSlice } from "@gotots/runtime/slice.js";
import { Node, SourceFile, Visitor } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";
import * as syntax from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast_generated.js";
import * as kind from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/kind_generated.js";
import * as flags from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/modifierflags.js";
import { NodeFlagsBlockScoped, NodeFlagsNone } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/nodeflags.js";
import {
  GetCombinedNodeFlags, GetHeritageElements, GetSourceFileOfNode, HasModifier,
  IsTypeOnlyImportDeclaration, IsTypeOnlyImportOrExportDeclaration,
  IsConstAssertion, IsVarAwaitUsing, IsVarConst, IsVarLet, IsVarUsing,
} from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/utilities.js";
import type { Node as PublicNode, SourceFile as PublicFile } from "./api.js";
import type { DeclarationKind, Modifier, SyntaxQueries } from "./syntax-api.js";
import { syntaxPredicates } from "./syntax-predicates.js";
import { syntaxViews } from "./syntax-views.js";
import type { SyntaxLists } from "./syntax-lists.js";
import { collect } from "./references.js";
import type { FileRef, NodeRef } from "./syntax.js";

const modifiers: Record<Modifier, number> = {
  public: flags.ModifierFlagsPublic, private: flags.ModifierFlagsPrivate,
  protected: flags.ModifierFlagsProtected, static: flags.ModifierFlagsStatic,
  abstract: flags.ModifierFlagsAbstract, ambient: flags.ModifierFlagsAmbient,
  override: flags.ModifierFlagsOverride, readonly: flags.ModifierFlagsReadonly,
  async: flags.ModifierFlagsAsync, accessor: flags.ModifierFlagsAccessor,
  default: flags.ModifierFlagsDefault, export: flags.ModifierFlagsExport, const: flags.ModifierFlagsConst,
};

export type NodeScope = {
  require(node: PublicNode): NodeRef;
  publish(node: NodeRef): PublicNode;
};

export function syntaxQueries(options: {
  nodes: NodeScope;
  lists: SyntaxLists;
  member(file: FileRef): PublicFile | undefined;
  sourceFile(file: PublicFile): FileRef;
}): SyntaxQueries {
  const { nodes, member, sourceFile } = options;
  const is = syntaxPredicates(nodes.require);
  const syntaxKindName = (value: number) => toHostString(kind.Kind_String(value));
  function single(get: (node: NodeRef) => NodeRef | undefined) {
    return (node: PublicNode | undefined) => {
      const child = node && get(nodes.require(node));
      return child && nodes.publish(child);
    };
  }
  function list(get: (node: NodeRef) => RuntimeSlice<NodeRef | undefined>) {
    return (node: PublicNode | undefined) => node ? collect(get(nodes.require(node))).map(nodes.publish) : [];
  }
  function forEachChildUntil(node: PublicNode | undefined, stop: (child: PublicNode) => boolean) {
    return !!node && Node.ForEachChild(nodes.require(node), new Visitor(child => !!child && stop(nodes.publish(child))));
  }
  return {
    is,
    as: syntaxViews(nodes, options.lists, is),
    syntaxKindName,
    kind: node => node && nodes.require(node).value.Kind,
    kindName: node => node ? syntaxKindName(nodes.require(node).value.Kind) : "Undefined",
    text: node => node ? toHostString(Node.Text(nodes.require(node))) : "",
    name: single(Node.Name),
    body: single(Node.Body),
    typeNode: single(Node.Type),
    questionToken: single(Node.QuestionToken),
    members: list(Node.Members),
    parameters: list(Node.Parameters),
    typeParameters: list(Node.TypeParameters),
    arguments: list(Node.Arguments),
    elements: list(Node.Elements),
    properties: list(Node.Properties),
    modifiers: list(Node.ModifierNodes),
    modifierFlags: node => node ? Node.ModifierFlags(nodes.require(node)) : flags.ModifierFlagsNone,
    hasModifier: (node, mask) => !!node && HasModifier(nodes.require(node), mask),
    hasModifierKind: (node, name) => !!node && HasModifier(nodes.require(node), modifiers[name]),
    isConstAssertion: node => !!node && IsConstAssertion(nodes.require(node)),
    extendsHeritageElements: list(node => GetHeritageElements(node, kind.KindExtendsKeyword)),
    implementsHeritageElements: list(node => GetHeritageElements(node, kind.KindImplementsKeyword)),
    isTypeOnlyImportDeclaration: input => !!input && IsTypeOnlyImportDeclaration(nodes.require(input)),
    isTypeOnlyImportOrExportDeclaration: input => !!input && IsTypeOnlyImportOrExportDeclaration(nodes.require(input)),
    getSourceFile(node) {
      const file = node && GetSourceFileOfNode(nodes.require(node));
      return file && member(file);
    },
    getPath: file => file ? toHostString(SourceFile.PathKey(sourceFile(file)).$value) : "",
    pos: node => Node.Pos(nodes.require(node)),
    end: node => Node.End(nodes.require(node)),
    forEachChildUntil,
    children(node) {
      const children: PublicNode[] = [];
      forEachChildUntil(node, child => {
        children.push(child);
        return false;
      });
      return children;
    },
    operatorKindName(input) {
      if (!input) return undefined;
      const node = nodes.require(input);
      const operator = syntax.IsBinaryExpression(node) ? Node.AsBinaryExpression(node)?.value.OperatorToken?.value.Kind
        : syntax.IsPrefixUnaryExpression(node) ? Node.AsPrefixUnaryExpression(node)?.value.Operator
        : syntax.IsPostfixUnaryExpression(node) ? Node.AsPostfixUnaryExpression(node)?.Operator
        : syntax.IsTypeOperatorNode(node) ? Node.AsTypeOperatorNode(node)?.value.Operator : undefined;
      return operator === undefined ? undefined : syntaxKindName(operator);
    },
    variableDeclarationKind: input => input && variableKind(nodes.require(input)),
  };
}

function variableKind(node: NodeRef): DeclarationKind | undefined {
  const list = syntax.IsVariableStatement(node) ? Node.AsVariableStatement(node)?.value.DeclarationList
    : syntax.IsVariableDeclaration(node) ? node.value.Parent : node;
  if (!list || !syntax.IsVariableDeclarationList(list)) return undefined;
  if (IsVarAwaitUsing(list)) return "await using";
  if (IsVarUsing(list)) return "using";
  if (IsVarConst(list)) return "const";
  if (IsVarLet(list)) return "let";
  return (GetCombinedNodeFlags(list) & NodeFlagsBlockScoped) === NodeFlagsNone ? "var" : undefined;
}
