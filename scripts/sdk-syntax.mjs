import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { compilerSource } from "./toolchain-registry.mjs";

const selected = `
  ArrayLiteralExpression ArrayTypeNode ArrowFunction AsExpression AwaitExpression BigIntLiteral
  BinaryExpression BindingElement BindingPattern Block BreakStatement CallExpression CaseBlock
  CaseClause CatchClause ClassDeclaration ClassStaticBlockDeclaration ComputedPropertyName
  ConditionalExpression ConstructorDeclaration ContinueStatement DefaultClause DeleteExpression
  DoStatement ElementAccessExpression EnumDeclaration EnumMember ExportAssignment ExportDeclaration
  ExportSpecifier ExpressionStatement ExpressionWithTypeArguments ForInOrOfStatement ForStatement
  FunctionDeclaration FunctionExpression GetAccessorDeclaration HeritageClause Identifier
  IfStatement ImportClause ImportDeclaration ImportSpecifier IndexSignatureDeclaration
  IndexedAccessTypeNode InterfaceDeclaration LabeledStatement LiteralTypeNode MethodDeclaration MethodSignatureDeclaration ModuleBlock
  NamedExports NamedImports NamedTupleMember NewExpression NoSubstitutionTemplateLiteral
  NonNullExpression NumericLiteral ObjectLiteralExpression OptionalTypeNode ParameterDeclaration
  ParenthesizedExpression ParenthesizedTypeNode PostfixUnaryExpression PrefixUnaryExpression
  PrivateIdentifier PropertyAccessExpression PropertyAssignment PropertyDeclaration
  PropertySignatureDeclaration QualifiedName RegularExpressionLiteral RestTypeNode ReturnStatement
  SatisfiesExpression SetAccessorDeclaration ShorthandPropertyAssignment SourceFile SpreadAssignment
  SpreadElement StringLiteral SwitchStatement TemplateExpression TemplateSpan ThrowStatement
  TryStatement TupleTypeNode TypeAliasDeclaration TypeAssertion TypeOfExpression TypeOperatorNode
  TypeParameterDeclaration TypeQueryNode TypeReferenceNode UnionTypeNode VariableDeclaration
  VariableDeclarationList VariableStatement VoidExpression WhileStatement YieldExpression
`.trim().split(/\s+/u);

const addressable = new Set(`
  ArrayTypeNode BinaryExpression Block CallExpression ClassDeclaration ConditionalExpression
  ElementAccessExpression ExpressionStatement ExpressionWithTypeArguments FunctionDeclaration
  HeritageClause Identifier IfStatement ImportSpecifier IndexedAccessTypeNode InterfaceDeclaration LiteralTypeNode
  MethodSignatureDeclaration NumericLiteral ObjectLiteralExpression ParameterDeclaration ParenthesizedExpression
  ParenthesizedTypeNode PrefixUnaryExpression PropertyAccessExpression PropertyAssignment
  PropertySignatureDeclaration ReturnStatement SourceFile StringLiteral TypeAliasDeclaration
  TypeOperatorNode TypeParameterDeclaration TypeReferenceNode UnionTypeNode VariableDeclaration
  VariableDeclarationList VariableStatement
`.trim().split(/\s+/u));

function inheritedField(bases, definition, name) {
  for (const key of definition.extends ?? []) {
    const base = bases[key];
    const field = base.fields?.[name];
    if (field && !field.noGo) return { field, path: key + "." + name };
    const resolved = inheritedField(bases, base, name);
    if (resolved) return { field: resolved.field, path: key + "." + resolved.path };
  }
}

function storage(schema, definition, member) {
  if (member.name === "Kind" || member.name === "Flags") {
    return { type: "number", read: "node.value." + member.name };
  }
  const actual = member.inherited ? inheritedField(schema.bases, definition, member.name)
    : { field: member, path: member.name };
  if (!actual) throw new Error("Missing AST field owner for " + member.name);
  const value = "record." + actual.path;
  const { type, list } = actual.field;
  if (list) {
    if (list !== "NodeList" && list !== "ModifierList") throw new Error("Unsupported list " + list);
    const read = list === "NodeList" ? "lists.nodes" : "lists.modifiers";
    return { type: list + " | undefined", read: read + "(input, " + value + ")" };
  }
  if (type === "string") return { type: "string", read: "toHostString(" + value + ")" };
  if (type === "bool") return { type: "boolean", read: value };
  if (Array.isArray(type) && type.every(value => value.startsWith("SyntaxKind.")) ||
      type === "TokenFlags" || type === "ImportPhaseModifierSyntaxKind") {
    return { type: "number", read: value };
  }
  return { type: "Node | undefined", read: "child(" + value + ")" };
}

function testFor(name) {
  if (name === "BindingPattern") return "is.IsObjectBindingPattern(input) || is.IsArrayBindingPattern(input)";
  if (name === "ForInOrOfStatement") return "is.IsForInStatement(input) || is.IsForOfStatement(input)";
  return "is.Is" + name + "(input)";
}

function syntaxViews(schema) {
  const contracts = [
    'import type { Node } from "./api.js";',
    'import type { NodeList, ModifierList } from "./syntax-api.js";',
    'export interface SyntaxViews {',
  ];
  const readers = [
    'import { toHostString } from "@gotots/gostdlib/internal/portable/utf8/codec.js";',
    'import { Node } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";',
    'import type { SyntaxViews } from "./syntax-views-api.js";',
    'import type { SyntaxPredicates } from "./syntax-api.js";',
    'import type { NodeScope } from "./syntax-access.js";',
    'import type { SyntaxLists } from "./syntax-lists.js";',
    'import type { NodeRef } from "./syntax.js";',
    'export function syntaxViews(nodes: NodeScope, lists: SyntaxLists, is: SyntaxPredicates): SyntaxViews {',
    '  const child = (node: NodeRef | undefined) => node && nodes.publish(node);',
    '  const views: SyntaxViews = {',
  ];
  for (const name of selected) {
    if (name === "DefaultClause") continue;
    const clause = name === "CaseClause";
    const view = clause ? "CaseOrDefaultClause" : name;
    const definition = schema.nodes.definitions[name];
    const fields = definition.members.filter(member => !member.goOnly);
    contracts.push("    As" + view + "(input: Node | undefined): {", "      readonly node: Node;");
    readers.push(
      "    As" + view + "(input) {",
      "      if (!input || !(" + (clause ? "is.IsCaseClause(input) || is.IsDefaultClause(input)" : testFor(name)) + ")) return undefined;",
      "      const node = nodes.require(input);",
      clause ? "      const record = is.IsCaseClause(input) ? Node.AsCaseClause(node) : Node.AsDefaultClause(node);" :
      "      const record = Node.As" + name + "(node)" + (addressable.has(name) ? "?.value" : "") + ";",
      '      if (!record) throw new Error("Missing ' + name + ' storage");',
      "      return { node: input,",
    );
    for (const field of fields) {
      const definitionField = storage(schema, definition, field);
      contracts.push("      readonly " + field.name + ": " + definitionField.type + ";");
      const read = clause && field.name === "Expression"
        ? '"Expression" in record ? ' + definitionField.read + ' : undefined' : definitionField.read;
      readers.push("        get " + field.name + "() { return " + read + "; },");
    }
    contracts.push("    } | undefined;");
    readers.push("      };", "    },");
  }
  contracts.push("}", "");
  readers.push("  };", "  return Object.freeze(views);", "}", "");
  return { "syntax-views-api.ts": contracts.join("\n"), "syntax-views.ts": readers.join("\n") };
}

const creations = `
  ArrayLiteralExpression ArrowFunction AsExpression BigIntLiteral BinaryExpression Block CallExpression
  ClassDeclaration ComputedPropertyName ConditionalExpression ConstructorDeclaration
  ElementAccessExpression EmptyStatement ExportDeclaration ExportSpecifier ExpressionStatement
  ExpressionWithTypeArguments FunctionDeclaration FunctionTypeNode GetAccessorDeclaration Identifier
  IfStatement ImportClause ImportDeclaration ImportSpecifier IndexedAccessTypeNode IntersectionTypeNode
  KeywordExpression KeywordTypeNode LiteralTypeNode MethodDeclaration NamedExports NamedImports
  NamespaceImport NewExpression NonNullExpression NumericLiteral ObjectLiteralExpression
  ParameterDeclaration ParenthesizedExpression PropertyAccessExpression PropertyAssignment
  PropertyDeclaration PropertySignatureDeclaration QualifiedName ReturnStatement SetAccessorDeclaration
  StringLiteral Token TypeAliasDeclaration TypeLiteralNode TypeOperatorNode TypeParameterDeclaration
  TypeQueryNode TypeReferenceNode UnionTypeNode VariableDeclaration VariableDeclarationList
  VariableStatement VoidExpression
`.trim().split(/\s+/u);

const updates = `
  Block CallExpression ClassDeclaration ConstructorDeclaration FunctionDeclaration MethodDeclaration
  ModuleBlock NamedExports NamedImports ParameterDeclaration SourceFile VariableDeclaration
  VariableDeclarationList VariableStatement CaseClause DefaultClause
`.trim().split(/\s+/u);

function factoryField(schema, definition, member) {
  const { type } = storage(schema, definition, member);
  const parameter = "arg" + member.name[0].toUpperCase() + member.name.slice(1);
  const field = member.inherited && inheritedField(schema.bases, definition, member.name);
  const optional = member.optional ?? field?.field?.optional ?? false;
  const required = type.includes(" | undefined") && !optional;
  const input = required ? type.split(" | ")[0] : type;
  const typed = parameter + ": " + input;
  let value;
  if (type.startsWith("NodeList")) value = "scope.list(" + parameter + ")";
  else if (type.startsWith("ModifierList")) value = "scope.modifiers(" + parameter + ")";
  else if (type.startsWith("Node ")) value = "scope.node(" + parameter + ")";
  else if (type === "string") value = "fromHostString(" + parameter + ")";
  else value = parameter;
  return { typed, parameter, value: required ? "scope.required(" + value + ", " + JSON.stringify(member.name) + ")" : value };
}

function factoryMethods(schema) {
  const contracts = [
    'import type { Node } from "./api.js";',
    'import type { NodeList, ModifierList } from "./syntax-api.js";',
    'export interface SyntaxFactory {',
  ];
  const implementation = [
    'import { fromHostString } from "@gotots/gostdlib/internal/portable/utf8/codec.js";',
    'import { Node } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";',
    'import { NodeFactory } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast_generated.js";',
    'import type { SyntaxFactory } from "./syntax-factory-api.js";',
    'import type { FactoryScope } from "./factory-scope.js";',
    'export function factoryMethods(scope: FactoryScope): SyntaxFactory {',
    '  return {',
  ];
  function emit(name, update) {
    const definition = schema.nodes.definitions[name];
    const fields = (definition.members ?? []).filter(member => !member.goOnly && !member.noFactory)
      .map(member => factoryField(schema, definition, member));
    if (update) fields.unshift({ typed: "input: Node", parameter: "input", value: "Node.As" + name + "(scope.node(input))" });
    const method = (update ? "update" : "create") + name;
    const native = (update ? "Update" : "New") + name;
    contracts.push("  " + method + "(" + fields.map(field => field.typed).join(", ") + "): Node;");
    implementation.push(
      "    " + method + "(" + fields.map(field => field.parameter).join(", ") + ") {",
      "      scope.check();",
    );
    if (update) implementation.push('      if (!scope.is.Is' + name + '(input)) throw new TypeError("Expected ' + name + ' for update");');
    implementation.push(
      "      return scope.publish(NodeFactory." + native + "(scope.factory,",
      ...fields.map(field => "        " + field.value + ","),
      "      ));",
      "    },",
    );
  }
  for (const name of creations) emit(name, false);
  for (const name of updates) emit(name, true);
  contracts.push("}", "");
  implementation.push("  };", "}", "");
  return { "syntax-factory-api.ts": contracts.join("\n"), "syntax-factory.ts": implementation.join("\n") };
}

function syntaxKinds(schema) {
  const kinds = schema.kinds.elements.filter(entry => typeof entry === "string").map(name => "Kind" + name);
  return {
    "syntax-kinds-api.ts": [
      "export type Kind = number;",
      ...kinds.map(kind => "export declare const " + kind + ": Kind;"),
      "export declare const NodeFlagsConst: number;",
      "",
    ].join("\n"),
    "syntax-kinds.ts": [
      "export {",
      ...kinds.map(kind => "  " + kind + ","),
      '} from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/kind_generated.js";',
      'export { NodeFlagsConst } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/nodeflags.js";',
      "",
    ].join("\n"),
  };
}

export async function writeSdkSyntax(root, target) {
  const schema = JSON.parse(await readFile(join(root, compilerSource.repository, "tools/scripts/tsc/ast.json"), "utf8"));
  const sources = { ...syntaxKinds(schema), ...syntaxViews(schema), ...factoryMethods(schema) };
  const paths = [];
  for (const [name, content] of Object.entries(sources)) {
    const path = "sdk/" + name;
    await writeFile(join(target, path), content, { flag: "wx" });
    paths.push(path);
  }
  return paths;
}
