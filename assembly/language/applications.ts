import type { Location } from "@tsonic/typescript-runtime";
import { RuntimeSlice } from "@gotots/runtime/slice.js";
import { Node, Visitor } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";
import { Symbol as CompilerSymbol } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/symbol.js";
import { IsFunctionLikeDeclaration } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/utilities.js";
import { IsCallExpression, IsNewExpression } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast_generated.js";
import { Checker } from "../modules/github.com/microsoft/!type!script/tsc/internal/checker/checker.js";
import { Signature } from "../modules/github.com/microsoft/!type!script/tsc/internal/checker/types.js";
import { newTypeMapper, type TypeMapper } from "../modules/github.com/microsoft/!type!script/tsc/internal/checker/mapper.js";
import type { NodeRef, TypeRef } from "./scalars.js";

export type CheckerRef = { value: Checker };
export type SignatureRef = Location<Signature>;

interface Definition {
  readonly node: NodeRef;
  readonly enclosing: Definition | undefined;
  readonly calls: NodeRef[];
  readonly contexts: Application[];
}

export interface Application {
  readonly definition: Definition;
  readonly selected: NodeRef | undefined;
  readonly parameters: readonly TypeRef[];
  readonly arguments: readonly TypeRef[];
  readonly mapper: Location<TypeMapper> | undefined;
  readonly calls: Map<Node, ApplicationCall>;
  readonly parent: Application | undefined;
  readonly requestedBy: NodeRef | undefined;
  readonly depth: number;
}

export interface ApplicationCall {
  readonly signature: SignatureRef;
  readonly declaration: NodeRef;
  readonly implementation: Application | undefined;
}

const limits = { applications: 100_000, depth: 100, argumentSlots: 1_000_000 };

function implementation(checker: CheckerRef, declaration: NodeRef) {
  if (!IsFunctionLikeDeclaration(declaration)) return undefined;
  if (Node.Body(declaration)) return declaration;
  const name = Node.Name(declaration);
  const symbol = name && Checker.GetSymbolAtLocation(checker, name);
  if (!symbol) return undefined;
  const declarations = CompilerSymbol.Declarations(symbol);
  for (let index = 0; index < declarations.length; index++) {
    const peer = declarations.get(index);
    if (peer && IsFunctionLikeDeclaration(peer) && Node.Body(peer)) return peer;
  }
  return undefined;
}

function required<Value>(value: Value | undefined): Value {
  if (!value) throw new Error("Missing selected signature substitution");
  return value;
}

function matches(left: readonly TypeRef[], right: readonly TypeRef[]) {
  return left.length === right.length && left.every((type, index) => type.value === right[index]?.value);
}

export function appliedType(checker: CheckerRef, context: Application, type: TypeRef) {
  return context.mapper ? required(Checker.instantiateType(checker, type, context.mapper)) : type;
}

export function applications(
  checker: CheckerRef, roots: readonly NodeRef[],
  exhausted: (site: NodeRef, resource: string, chain: readonly NodeRef[]) => void,
) {
  const owners = new WeakMap<Node, Definition>();
  const definitions: Definition[] = [];
  const queue: Application[] = [];
  let argumentSlots = 0;
  let stopped = false;

  function discover(root: NodeRef) {
    const stack: { node: NodeRef; enclosing: Definition | undefined }[] = [{ node: root, enclosing: undefined }];
    while (stack.length) {
      const { node, enclosing } = required(stack.pop());
      let owner = enclosing;
      if (!owner || IsFunctionLikeDeclaration(node) && Node.Body(node)) {
        const definition: Definition = { node, enclosing, calls: [], contexts: [] };
        definitions.push(definition);
        const opened: Application = {
          definition, selected: undefined, arguments: [], parameters: [], mapper: undefined,
          parent: undefined, requestedBy: undefined, calls: new Map(), depth: 0,
        };
        definition.contexts.push(opened);
        queue.push(opened);
        owner = definition;
      }
      owners.set(node.value, owner);
      if (IsCallExpression(node) || IsNewExpression(node)) owner.calls.push(node);
      const start = stack.length;
      Node.ForEachChild(node, new Visitor(child => {
        if (child) stack.push({ node: child, enclosing: owner });
        return false;
      }));
      for (let low = start, high = stack.length - 1; low < high; low++, high--) {
        const prior = required(stack[low]);
        stack[low] = required(stack[high]);
        stack[high] = prior;
      }
    }
  }
  for (const root of roots) discover(root);

  function stop(outer: Application, site: NodeRef, resource: string) {
    const chain = [site];
    for (let parent: Application | undefined = outer; parent?.requestedBy; parent = parent.parent) {
      chain.push(parent.requestedBy);
    }
    stopped = true;
    exhausted(site, resource, chain.reverse());
    return undefined;
  }

  function instantiate(
    outer: Application, site: NodeRef, declaration: NodeRef, signature: SignatureRef, body: Definition,
  ): Application | undefined {
    const args = Checker.GetTypeArgumentsForResolvedSignature(checker, signature);
    const open = required(body.contexts[0]);
    if (!args.length) return open;
    const own = Checker.GetSignatureFromDeclaration(checker, body.node);
    if (!own) throw new Error("Selected a declaration without a signature");
    const formals = Signature.TypeParameters(own);
    if (args.length !== formals.length) return open;
    const parameters: TypeRef[] = [];
    const values: TypeRef[] = [];
    for (let index = 0; index < args.length; index++) {
      parameters.push(required(formals.get(index)));
      values.push(appliedType(checker, outer, required(args.get(index))));
    }
    if (matches(parameters, values)) return open;
    const prior = body.contexts.find(context => context.selected?.value === declaration.value
      && matches(context.arguments, values));
    if (prior) return prior;
    if (outer.depth >= limits.depth) return stop(outer, site, "specialization depth");
    if (queue.length - definitions.length >= limits.applications) return stop(outer, site, "distinct applications");
    if (argumentSlots + args.length > limits.argumentSlots) return stop(outer, site, "type arguments");
    argumentSlots += args.length;
    const mapper = required(newTypeMapper(formals, RuntimeSlice.literal<TypeRef | undefined>(values)));
    const context: Application = {
      definition: body, selected: declaration, parameters, arguments: values, mapper,
      parent: outer, requestedBy: site, calls: new Map(), depth: outer.depth + 1,
    };
    body.contexts.push(context);
    queue.push(context);
    return context;
  }

  for (const context of queue) {
    if (stopped) break;
    for (const site of context.definition.calls) {
      const signature = Checker.GetResolvedSignature(checker, site);
      const declaration = signature && Signature.Declaration(signature);
      if (!signature || !declaration) continue;
      const node = implementation(checker, declaration);
      const body = node && owners.get(node.value);
      const selected = body && instantiate(context, site, declaration, signature, body);
      if (stopped) break;
      const applied = context.mapper ? required(Checker.instantiateSignature(checker, signature, context.mapper)) : signature;
      context.calls.set(site.value, { signature: applied, declaration, implementation: selected });
    }
  }

  return { definitions, contexts: (node: NodeRef) => owners.get(node.value)?.contexts ?? [] };
}
