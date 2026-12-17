import { parse } from "acorn";
import { EXPRESSIONS_PRECEDENCE, generate, NEEDS_PARENTHESES } from "astring";

const grammar = { ecmaVersion: 2022, sourceType: "module" };

export function scopeExecutable(source) {
  const graph = parse(source, grammar);
  const module = parse("await (async () => {})();", grammar);
  const statements = module.body[0].expression.argument.callee.body.body;
  const exports = [];
  const exposed = new Set();
  for (const statement of graph.body) {
    if (statement.type === "ExportNamedDeclaration") {
      if (statement.source !== null || statement.declaration !== null) {
        throw new Error("Expected local export specifiers in executable graph");
      }
      exports.push(statement);
      for (const { local } of statement.specifiers) exposed.add(local.name);
    }
  }

  const outer = [];
  for (const statement of graph.body) {
    switch (statement.type) {
      case "ImportDeclaration":
        outer.push(statement);
        break;
      case "ExportNamedDeclaration":
        break;
      case "ExportAllDeclaration":
      case "ExportDefaultDeclaration":
        throw new Error("Executable entry points require named local exports");
      case "VariableDeclaration":
        placeVariables(statement, exposed, outer, statements);
        break;
      default:
        statements.push(statement);
    }
  }
  if (exposed.size !== 0) {
    throw new Error("Executable exports require top-level output variables");
  }
  module.body = [...outer, ...module.body, ...exports];
  selectObjectMethods(module);
  const linked = generate(module, {
    indent: "",
    expressionsPrecedence: { ...EXPRESSIONS_PRECEDENCE, ChainExpression: NEEDS_PARENTHESES },
  });
  if (!sameSyntax(module, parse(linked, grammar))) {
    throw new Error("Executable scope printer changed the linked syntax tree");
  }
  return linked;
}

function selectObjectMethods(node) {
  if (!node || typeof node !== "object") return true;
  if (node.type === "ThisExpression" || node.type === "Super" || node.type === "MetaProperty" ||
      (node.type === "Identifier" && (node.name === "arguments" || node.name === "eval"))) {
    return false;
  }
  let independent = true;
  for (const child of Object.values(node)) {
    if (!selectObjectMethods(child)) independent = false;
  }
  if (independent && node.type === "Property" && node.kind === "init" && !node.computed &&
      (node.key.name ?? node.key.value) !== "__proto__" && node.value.type === "ArrowFunctionExpression") {
    const arrow = node.value;
    node.method = true;
    node.value = {
      ...arrow,
      type: "FunctionExpression",
      id: null,
      expression: false,
      body: arrow.expression
        ? { type: "BlockStatement", body: [{ type: "ReturnStatement", argument: arrow.body }] }
        : arrow.body,
    };
  }
  return independent;
}

function sameSyntax(left, right) {
  if (Object.is(left, right)) return true;
  if (!left || !right || typeof left !== "object" || typeof right !== "object") return false;
  if (Array.isArray(left)) {
    return Array.isArray(right) && left.length === right.length &&
      left.every((value, index) => sameSyntax(value, right[index]));
  }
  if (left instanceof RegExp) {
    return right instanceof RegExp && left.source === right.source && left.flags === right.flags;
  }
  const fields = Object.keys(left).filter(key => key !== "start" && key !== "end");
  return fields.length === Object.keys(right).filter(key => key !== "start" && key !== "end").length &&
    fields.every(key => Object.hasOwn(right, key) && sameSyntax(left[key], right[key]));
}

function placeVariables(statement, exposed, outer, statements) {
  if (!statement.declarations.some(({ id }) => exposed.has(id.name))) {
    statements.push(statement);
    return;
  }
  for (const declaration of statement.declarations) {
    if (!exposed.delete(declaration.id.name)) {
      statements.push({ ...statement, declarations: [declaration] });
      continue;
    }
    if (statement.kind !== "var") {
      throw new Error("Executable output variable must have module-wide initialization");
    }
    const { id, init } = declaration;
    outer.push({ ...statement, declarations: [{ ...declaration, init: null }] });
    if (init !== null) {
      statements.push({
        type: "ExpressionStatement",
        expression: { type: "AssignmentExpression", operator: "=", left: id, right: init },
      });
    }
  }
}
