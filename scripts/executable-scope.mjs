import { parse } from "acorn";
import { EXPRESSIONS_PRECEDENCE, generate, NEEDS_PARENTHESES } from "astring";

const grammar = { ecmaVersion: 2022, sourceType: "module" };

export function linkSliceRuntime(source) {
  const module = parse(source, grammar);
  const declaration = module.body.find(statement =>
    statement.type === "ExportNamedDeclaration" &&
    statement.declaration?.type === "ClassDeclaration" &&
    statement.declaration.id.name === "RuntimeSlice"
  )?.declaration;
  const members = declaration?.body.body;
  const expected = parse(`
    class RuntimeSlice {
      backing;
      offset;
      length;
      capacity;
      constructor(backing, offset, length, capacity) {
        this.backing = backing;
        this.offset = offset;
        this.length = length;
        this.capacity = capacity;
      }
      static nil() { return new RuntimeSlice(null, 0, 0, 0); }
    }
  `, grammar).body[0].body.body;
  const shape = members?.filter(member =>
    member.type !== "MethodDefinition" || member.kind === "constructor" ||
    member.computed || member.key.type !== "Identifier" || member.key.name === "nil"
  );
  if (!declaration || declaration.superClass || !sameSyntax(expected, shape)) {
    throw new Error("Unexpected executable slice descriptor contract");
  }
  const [shared, freeze] = parse(`
    class RuntimeSlice {
      static #empty = new RuntimeSlice(null, 0, 0, 0);
      static nil() { return RuntimeSlice.#empty; }
    }
    globalThis.Object.freeze(RuntimeSlice.nil());
  `, grammar).body;
  members.splice(members.indexOf(shape.at(-1)), 1, ...shared.body.body);
  const position = module.body.findIndex(statement => statement.declaration === declaration);
  module.body.splice(position + 1, 0, freeze);
  return printModule(module);
}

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
  selectConstructorWrites(module, statements);
  selectObjectMethods(module);
  return printModule(module);
}

function printModule(module) {
  const linked = generate(module, {
    indent: "",
    expressionsPrecedence: { ...EXPRESSIONS_PRECEDENCE, ChainExpression: NEEDS_PARENTHESES },
  });
  if (!sameSyntax(module, parse(linked, grammar))) {
    throw new Error("Executable scope printer changed the linked syntax tree");
  }
  return linked;
}

const prototypeAccess = new Set([
  "prototype", "__proto__", "constructor", "__defineGetter__", "__defineSetter__",
  "getPrototypeOf", "setPrototypeOf", "defineProperty", "defineProperties",
]);
const dynamicConstruction = new Set(["Reflect", "Proxy", "Function", "eval"]);

function selectConstructorWrites(graph, statements) {
  const bindings = new Map();
  const candidates = [];
  for (const statement of statements) {
    if (statement.type !== "VariableDeclaration") continue;
    for (const { id, init } of statement.declarations) {
      if (id.type !== "Identifier") continue;
      const fields = initializedFields(init);
      if (!fields) continue;
      const item = { id, init, fields, closed: true };
      candidates.push(item);
      for (const binding of [id, init.id]) {
        if (binding === null) continue;
        const previous = bindings.get(binding.name);
        if (previous && previous !== item) {
          previous.closed = false;
          item.closed = false;
        }
        bindings.set(binding.name, item);
      }
    }
  }
  if (!candidates.length) return;
  const inherited = new Set();
  let indirect = false;
  function inspect(node, parent) {
    if (!node || typeof node !== "object" || indirect) return;
    if (node.type === "MemberExpression") {
      const name = node.computed ? node.property.value : node.property.name;
      if (prototypeAccess.has(name)) indirect = true;
    }
    if (node.superClass) {
      for (const member of node.body.body) {
        if (member.static || (member.kind !== "get" && member.kind !== "set")) continue;
        if (member.computed) indirect = true;
        inherited.add(member.key.name ?? member.key.value);
      }
    }
    if (node.type === "Identifier") {
      if (dynamicConstruction.has(node.name)) indirect = true;
      const item = bindings.get(node.name);
      if (!item || node === item.id || node === item.init.id) return;
      if (parent.type === "MemberExpression" && !parent.computed) return;
      if (parent.key === node && !parent.computed && !parent.shorthand) return;
      if (parent.type === "NewExpression" && parent.callee === node) return;
      if (parent.superClass !== node) item.closed = false;
      return;
    }
    for (const child of Object.values(node)) inspect(child, node);
  }
  inspect(graph);
  if (indirect) return;
  for (const { closed, fields, init } of candidates) {
    if (!closed || fields.some(name => inherited.has(name))) continue;
    init.body.body = init.body.body.filter(member => member.static || member.type !== "PropertyDefinition");
  }
}

function initializedFields(node) {
  if (node?.type !== "ClassExpression" || node.superClass !== null) return;
  const members = node.body.body;
  const constructor = members.find(member => member.kind === "constructor")?.value;
  if (!constructor || constructor.params.some(param => param.type !== "Identifier")) return;
  const fields = [];
  const accessors = new Set();
  for (const member of members) {
    if (member.computed || member.type === "StaticBlock") return;
    if (member.type === "PropertyDefinition") {
      if (member.static) {
        if (!isStaticInstance(member.value, node.id)) return;
      } else {
        if (member.value !== null || member.key.type !== "Identifier" || member.key.name === "__proto__") return;
        fields.push(member.key.name);
      }
    } else if (!member.static && (member.kind === "get" || member.kind === "set")) {
      accessors.add(member.key.name ?? member.key.value);
    }
  }
  if (!fields.length || new Set(fields).size !== fields.length) return;
  const params = new Set(constructor.params.map(param => param.name));
  for (const [index, name] of fields.entries()) {
    const statement = constructor.body.body[index];
    if (statement?.type !== "ExpressionStatement") return;
    const assignment = statement.expression;
    if (accessors.has(name) || assignment.type !== "AssignmentExpression" || assignment.operator !== "=") return;
    const { left, right } = assignment;
    if (left.type !== "MemberExpression" || left.computed || left.object.type !== "ThisExpression" ||
        left.property.type !== "Identifier" || left.property.name !== name) return;
    if (!literal(right) && right.type !== "ThisExpression" &&
        !(right.type === "Identifier" && params.has(right.name))) return;
  }
  return fields;
}

function literal(value) {
  return value.type === "Literal" ||
    (value.type === "UnaryExpression" && value.operator === "void" && value.argument.type === "Literal");
}

function isStaticInstance(value, id) {
  return value?.type === "NewExpression" && id !== null &&
    value.callee.type === "Identifier" && value.callee.name === id.name && value.arguments.every(literal);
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
