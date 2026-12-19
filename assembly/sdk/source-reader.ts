import { Node } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";
import { Symbol as CompilerSymbol } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/symbol.js";
import { SymbolFlagsAlias } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/symbolflags.js";
import { IsTypeNode } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/utilities.js";
import * as kind from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/kind_generated.js";
import { Checker } from "../modules/github.com/microsoft/!type!script/tsc/internal/checker/checker.js";
import { Signature } from "../modules/github.com/microsoft/!type!script/tsc/internal/checker/types.js";
import { appliedType, type Application, type ApplicationCall, type applications } from "../language/applications.js";
import { spelling } from "../language/literals.js";
import { unaryOperator, type SourceOperations } from "../language/operations.js";
import { numeric, type NodeRef, type ScalarRegistry, type TypeRef } from "../language/scalars.js";
import { checkerQueries } from "./checker.js";
import { collect } from "./references.js";
import { primaryDeclaration } from "./type-shape.js";
import type { openProgram } from "./program.js";
import type { syntaxReader } from "./syntax.js";
import type { Node as PublicNode, SourceFile } from "./api.js";
import type {
  CheckedFile, CheckedUse, SelectedCall, SourceBinding, SourceContext, SourceOperation, SourceReader,
} from "./tsonic-api.js";

export function sourceReader(
  session: ReturnType<typeof openProgram>, tree: ReturnType<typeof syntaxReader>,
  registry: ScalarRegistry, graph: ReturnType<typeof applications>, operations: SourceOperations,
) {
  const { checker } = session;
  const { nodes, files, ast } = tree;
  const { owners, typeShape, queries } = checkerQueries(checker, nodes, true);
  const { types, symbols, signatures } = owners;
  const issued = new WeakMap<object, Application>();
  const tokens = new WeakMap<Application, SourceContext>();
  const fileViews = new WeakMap<SourceFile, CheckedFile>();
  const uses = new WeakMap<Application, WeakMap<Node, CheckedUse>>();

  function registered(value: object): value is SourceContext {
    return issued.has(value);
  }

  function token(context: Application): SourceContext {
    const prior = tokens.get(context);
    if (prior) return prior;
    const value = Object.freeze({
      definition: nodes.publish(context.definition.node),
      kind: context.selected ? "application" : "definition",
      substitutions: Object.freeze(context.parameters.map((parameter, index) => {
        const argument = context.arguments[index];
        if (!argument) throw new Error("Missing checked type argument");
        return Object.freeze({ parameter: types.publish(parameter), argument: types.publish(argument) });
      })),
    });
    issued.set(value, context);
    if (!registered(value)) throw new Error("Missing source context");
    tokens.set(context, value);
    return value;
  }

  function binding(node: NodeRef): SourceBinding | undefined {
    let symbol = Checker.GetSymbolAtLocation(checker, node);
    const aliases: PublicNode[] = [];
    const seen = new Set<CompilerSymbol>();
    while (symbol && CompilerSymbol.Flags(symbol) & SymbolFlagsAlias) {
      if (seen.has(symbol.value)) throw new Error("Accepted an unresolved alias cycle");
      seen.add(symbol.value);
      aliases.push(...collect(CompilerSymbol.Declarations(symbol)).map(nodes.publish));
      symbol = Checker.GetImmediateAliasedSymbol(checker, symbol);
    }
    if (!symbol) return undefined;
    const declaration = primaryDeclaration(symbol);
    if (!declaration) return undefined;
    return Object.freeze({
      symbol: symbols.publish(symbol), declaration: nodes.publish(declaration),
      declarations: Object.freeze(collect(CompilerSymbol.Declarations(symbol)).map(nodes.publish)),
      aliases: Object.freeze(aliases),
    });
  }

  function selection(node: NodeRef, selected: ApplicationCall, result: TypeRef): SelectedCall {
    const { signature, declaration, implementation } = selected;
    const parameters = collect(Signature.Parameters(signature)).map((parameter, index) => {
      const type = Checker.getTypeAtPosition(checker, signature, index);
      if (!type) throw new Error("Missing applied callable parameter");
      return types.publish(type);
    });
    return Object.freeze({
      signature: signatures.publish(signature), declaration: nodes.publish(declaration),
      arguments: Object.freeze(collect(Node.Arguments(node)).map(nodes.publish)),
      parameters: Object.freeze(parameters), result: types.publish(result),
      body: implementation && token(implementation),
    });
  }

  function operation(node: NodeRef, context: Application, type: TypeRef): SourceOperation | undefined {
    const selected = context.calls.get(node.value);
    if (selected) {
      const call = selection(node, selected, type);
      const domain = registry.binding(selected.declaration);
      if (numeric(domain)) return { kind: "conversion", domain, call };
      return node.value.Kind === kind.KindNewExpression ? { kind: "construction", call } : { kind: "invocation", call };
    }
    switch (node.value.Kind) {
      case kind.KindBigIntLiteral: case kind.KindNumericLiteral: case kind.KindStringLiteral:
      case kind.KindNoSubstitutionTemplateLiteral: case kind.KindTrueKeyword: case kind.KindFalseKeyword:
      case kind.KindNullKeyword:
        return { kind: "literal", spelling: spelling(node) };
      case kind.KindIdentifier: {
        const selectedBinding = binding(node);
        return selectedBinding && { kind: "reference", binding: selectedBinding };
      }
      case kind.KindBinaryExpression: {
        const expression = Node.AsBinaryExpression(node)?.value;
        if (!expression?.Left || !expression.Right || !expression.OperatorToken) return undefined;
        const selected = operations.binary(node, owners.typeAt);
        return selected && {
          kind: "binary", operator: selected.operator, domain: selected.domain,
          left: nodes.publish(expression.Left), right: nodes.publish(expression.Right),
        };
      }
      case kind.KindPrefixUnaryExpression: {
        const expression = Node.AsPrefixUnaryExpression(node)?.value;
        const domain = registry.domain(type);
        if (!expression?.Operand || !numeric(domain)) return undefined;
        const operator = unaryOperator(expression.Operator);
        return operator && { kind: "unary", operator, domain, operand: nodes.publish(expression.Operand) };
      }
      default:
        return IsTypeNode(node) ? { kind: "type", binding: binding(node) } : undefined;
    }
  }

  function read(reference: PublicNode, selection?: SourceContext): CheckedUse | undefined {
    const node = nodes.require(reference);
    const contexts = graph.contexts(node);
    const context = selection === undefined ? contexts.length === 1 ? contexts[0] : undefined : issued.get(selection);
    if (selection !== undefined && (!context || !contexts.includes(context))) {
      throw new TypeError("Expected an exact application context for this source use");
    }
    if (!context) return undefined;
    let observations = uses.get(context);
    if (!observations) {
      observations = new WeakMap();
      uses.set(context, observations);
    }
    const prior = observations.get(node.value);
    if (prior) return prior;
    const actual = operations.fittedOperand(node, owners.typeAt) ?? owners.typeAt(node);
    if (!actual) return undefined;
    const type = appliedType(checker, context, actual);
    const result = operation(node, context, type);
    if (!result) return undefined;
    const value = Object.freeze({
      node: reference, type: types.publish(type), context: token(context), operation: Object.freeze(result),
    });
    observations.set(node.value, value);
    return value;
  }

  const { getConstantValue, ...shape } = typeShape;
  const reader: SourceReader = {
    contexts: node => Object.freeze(graph.contexts(nodes.require(node)).map(token)),
    read, domain: type => registry.domain(types.require(type)), typeToString: queries.typeToString,
    typeShape: Object.freeze(shape),
  };

  function getSourceFileQueries(file: SourceFile) {
    files.require(file);
    const old = fileViews.get(file);
    if (old) return old;
    const view = Object.freeze({ sourceFile: file, ast, ...reader });
    fileViews.set(file, view);
    return view;
  }
  return { ...reader, getSourceFileQueries };
}
