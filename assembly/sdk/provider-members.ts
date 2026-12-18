import type {
  Node, ProviderVirtualDeclarationFact, SourceFileQueries, Symbol,
} from "./api.js";
import type {
  ArgumentPassingMode, ProviderExportDeclaration, ProviderMemberDeclaration, ProviderParameterDeclaration,
} from "./declarations.js";
import { getProviderPropertyNameText, getProviderTypeFamilyVariantNominalMemberName } from "./model-names.js";
import {
  KindCallSignature, KindConstructor, KindEnumMember, KindIndexSignature, KindMethodDeclaration,
  KindMethodSignature, KindPropertyDeclaration, KindPropertySignature,
} from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/kind_generated.js";

export type ParameterWriter = (subject: Node | Symbol, mode: ArgumentPassingMode) => void;

export function memberIdentity(owner: ProviderVirtualDeclarationFact, member: ProviderMemberDeclaration) {
  const name = getProviderPropertyNameText(member.name);
  const key = typeof member.name !== "string" && member.name.kind === "well-known-symbol"
    ? Object.freeze({ kind: member.name.kind, name: member.name.name })
    : Object.freeze({ kind: "property-key", name });
  return { ...owner, memberName: name, memberKey: key, memberId: member.id, memberStatic: member.static === true };
}

export function bindParameters(
  { ast, checker }: SourceFileQueries, signature: Node,
  parameters: readonly ProviderParameterDeclaration[], set: ParameterWriter,
) {
  const declarations = ast.parameters(signature);
  if (declarations.length !== parameters.length) throw new Error("Provider signature parameter count differs");
  for (const [index, parameter] of parameters.entries()) {
    const declaration = declarations[index];
    const name = ast.name(declaration);
    if (!declaration || !name || ast.text(name) !== parameter.name) throw new Error("Provider parameter identity differs");
    if (!parameter.passingMode) continue;
    const symbol = checker.getSymbolAtLocation(name);
    if (!symbol) throw new Error("Missing provider parameter binding");
    set(declaration, parameter.passingMode);
    set(symbol, parameter.passingMode);
  }
}

export function bindProviderMembers(
  queries: SourceFileQueries, definition: ProviderExportDeclaration,
  owner: ProviderVirtualDeclarationFact, declaration: Node,
  publish: (subject: Node | Symbol, fact: ProviderVirtualDeclarationFact) => void,
  setParameter: ParameterWriter,
) {
  const { ast, checker } = queries;
  const callable = definition.kind === "function" || definition.kind === "namespace";
  if (!callable && definition.kind !== "class" && definition.kind !== "interface" && definition.kind !== "enum") return;
  const members = ast.members(callable ? ast.typeNode(declaration) : declaration);
  let index = 0;
  function next(kind: number) {
    const node = members[index++];
    if (!node || ast.kind(node) !== kind) throw new Error("Provider member order differs for " + owner.exportId);
    return node;
  }
  if (definition.kind === "class" && definition.sourceTypeFamily) {
    const name = getProviderTypeFamilyVariantNominalMemberName(owner.moduleSpecifier, definition);
    if (ast.text(ast.name(next(KindPropertyDeclaration))) !== name) throw new Error("Provider nominal field differs");
  }
  for (const signature of definition.signatures ?? []) {
    const node = next(KindCallSignature);
    publish(node, { ...owner, signatureId: signature.id });
    bindParameters(queries, node, signature.parameters, setParameter);
  }
  for (const member of definition.members ?? []) {
    const fact = memberIdentity(owner, member);
    const kind = definition.kind === "enum" ? KindEnumMember :
      member.kind === "constructor" ? KindConstructor : member.kind === "indexer" ? KindIndexSignature :
      member.kind === "method" ? (definition.kind === "class" ? KindMethodDeclaration : KindMethodSignature) :
      definition.kind === "class" ? KindPropertyDeclaration : KindPropertySignature;
    for (const signature of member.signatures ?? [undefined]) {
      const node = next(kind);
      if (kind !== KindConstructor && kind !== KindIndexSignature) {
        const name = ast.name(node);
        if (!name) throw new Error("Provider member has no name");
        if (fact.memberKey.kind === "well-known-symbol") {
          const expression = ast.as.AsComputedPropertyName(name)?.Expression;
          const access = ast.as.AsPropertyAccessExpression(expression);
          if (!access || ast.text(access.Expression) !== "Symbol" || ast.text(access.name) !== fact.memberKey.name) {
            throw new Error("Provider symbol key differs");
          }
        } else if (ast.text(name) !== fact.memberName) {
          throw new Error("Provider member name differs for " + member.id);
        }
        if (ast.hasModifierKind(node, "static") !== (member.static === true)) throw new Error("Provider member side differs");
        const symbol = checker.getSymbolAtLocation(name);
        if (symbol) publish(symbol, fact);
      }
      publish(node, signature ? { ...fact, signatureId: signature.id } : fact);
      if (signature) bindParameters(queries, node, signature.parameters, setParameter);
    }
  }
  if (index !== members.length) throw new Error("Unexpected provider member in " + owner.exportId);
}
