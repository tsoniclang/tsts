import type { CompilerExtension, Node, SourceMarkerFact, SourceProgramQueries, Symbol } from "./api.js";
import type {
  SourceCallMarkerDeclaration, SourcePrimitiveDeclaration, SourcePrimitiveFact, SourceSemanticsModule, SourceTypeMarkerDeclaration,
} from "./declarations.js";
import { defineExtensionFactKey } from "./facts.js";
import { sourceSemanticsExtensionId } from "./operation-keys.js";
import { recordCall, recordType } from "./source-operations.js";

export const sourcePrimitiveFactKey = defineExtensionFactKey<SourcePrimitiveFact>({
  extensionId: sourceSemanticsExtensionId,
  name: "sourcePrimitive",
  snapshot: fact => Object.freeze({ ...fact }),
  equals: (left, right) => left.kind === right.kind && left.runtimeBase === right.runtimeBase
    && left.signed === right.signed && left.width === right.width,
});

export const sourcePrimitive = (
  exportName: string, primitive: SourcePrimitiveFact["kind"], runtimeBase: SourcePrimitiveFact["runtimeBase"],
  signed?: boolean, width?: number,
): SourcePrimitiveDeclaration => Object.freeze({
  kind: "source-primitive", exportName, primitive, runtimeBase, ...(signed !== undefined && { signed }),
  ...(width !== undefined && { width }),
});

export const sourceMarkerFactKey = defineExtensionFactKey<SourceMarkerFact>({
  extensionId: sourceSemanticsExtensionId,
  name: "sourceMarker",
  snapshot: marker => Object.freeze({ ...marker }),
  equals: (left, right) => left.kind === right.kind && left.marker === right.marker && left.exportName === right.exportName,
});

function selectedModule(source: SourceProgramQueries, literal: Node, modules: readonly SourceSemanticsModule[]) {
  const specifier = source.getModuleSpecifierText(literal);
  if (specifier === undefined) return undefined;
  let match: SourceSemanticsModule | undefined;
  for (const module of modules) {
    if (module.moduleSpecifier !== specifier) continue;
    if (module.packageName !== undefined || module.packageVersion !== undefined) {
      const actual = source.getCheckedModulePackage(literal);
      if (!actual || (module.packageName !== undefined && actual.name !== module.packageName)
          || (module.packageVersion !== undefined && actual.version !== module.packageVersion)) continue;
    }
    if (match) throw new Error("Ambiguous source semantics for " + specifier);
    match = module;
  }
  return match;
}

export function visit(source: SourceProgramQueries, file: Node, action: (node: Node) => void) {
  const pending = [file];
  while (pending.length) {
    const node = pending.pop();
    if (!node) break;
    action(node);
    const start = pending.length;
    source.ast.forEachChild(node, child => pending.push(child));
    for (let first = start, last = pending.length - 1; first < last; first++, last--) {
      const left = pending[first];
      const right = pending[last];
      if (!left || !right) throw new Error("Missing compiler child");
      pending[first] = right;
      pending[last] = left;
    }
  }
}

function declarations(module: SourceSemanticsModule) {
  const names = new Set<string>();
  return module.exports.map(entry => {
    const id = (entry.kind === "call-marker" ? "value:" : "type:") + entry.exportName;
    if (names.has(id)) throw new TypeError("Duplicate source export in " + module.moduleSpecifier + ": " + id);
    names.add(id);
    if (module.capabilities && !module.capabilities.includes(entry.kind === "source-primitive" ? "primitive" : entry.kind)) {
      throw new TypeError("Undeclared source capability in " + module.moduleSpecifier);
    }
    return Object.freeze({ ...entry });
  });
}

export const createSourceSemanticsExtension = (
  input: { readonly modules: readonly SourceSemanticsModule[] },
): CompilerExtension => {
  const modules = input.modules.map(module => ({ ...module, exports: declarations(module) }));
  return {
    identity: { id: sourceSemanticsExtensionId, version: "1.0.0", diagnosticRange: { start: 9901101, end: 9901103 } },
    analyzeSource({ source, facts, diagnostics }) {
      const registered = new WeakMap<Symbol, SourceSemanticsModule>();
      const markers = new Map<Symbol, { call?: SourceCallMarkerDeclaration; type?: SourceTypeMarkerDeclaration }>();
      for (const file of source.getSourceFiles()) {
        const { ast, checker } = source.getSourceFileQueries(file);
        for (const node of ast.imports(file)) {
          const selected = selectedModule(source, node, modules);
          if (!selected) continue;
          const symbol = checker.getSymbolAtLocation(node);
          if (!symbol || registered.get(symbol) === selected) continue;
          if (registered.has(symbol)) throw new Error("Conflicting module registrations: " + selected.moduleSpecifier);
          registered.set(symbol, selected);
          const table = new Map(checker.getExportsOfModule(symbol).map(entry => [checker.getSymbolName(entry), entry]));
          for (const entry of selected.exports) {
            const exported = table.get(entry.exportName);
            const target = exported && checker.getAliasedSymbol(exported);
            if (!target) continue;
            if (entry.kind === "source-primitive") {
              const { primitive, runtimeBase, signed, width } = entry;
              facts.set(target, sourcePrimitiveFactKey, {
                kind: primitive, runtimeBase, ...(signed === undefined ? {} : { signed }),
                ...(width === undefined ? {} : { width }),
              });
            } else {
              const roles = markers.get(target) ?? {};
              const existing = entry.kind === "call-marker" ? roles.call : roles.type;
              if (existing && !sourceMarkerFactKey.equals(existing, entry)) {
                throw new Error("Conflicting source markers for " + entry.exportName);
              }
              if (entry.kind === "call-marker") roles.call = entry;
              else roles.type = entry;
              markers.set(target, roles);
            }
          }
        }
      }
      for (const [symbol, { call, type }] of markers) {
        if (type && facts.has(symbol, sourcePrimitiveFactKey)) throw new Error("Incompatible type roles on one resolved declaration");
        if (call && !type) facts.set(symbol, sourceMarkerFactKey, call);
        if (type && !call) facts.set(symbol, sourceMarkerFactKey, type);
      }
      for (const file of source.getSourceFiles()) {
        const { ast, checker } = source.getSourceFileQueries(file);
        const structs: { node: Node; marker: SourceCallMarkerDeclaration }[] = [];
        visit(source, file, node => {
          const call = ast.is.IsCallExpression(node);
          if (!call && !ast.is.IsTypeReferenceNode(node) && !ast.is.IsImportTypeNode(node)) return;
          const name = call ? ast.callee(node) : ast.typeReferenceName(node);
          const reference = name && checker.getSymbolAtLocation(name);
          const symbol = reference && checker.getAliasedSymbol(reference);
          if (!symbol || !name) return;
          if (call) {
            const marker = markers.get(symbol)?.call;
            if (!marker) return;
            facts.set(node, sourceMarkerFactKey, marker);
            facts.set(name, sourceMarkerFactKey, marker);
            if (marker.marker === "struct") structs.push({ node, marker });
            else recordCall(ast, checker, facts, diagnostics, node, marker);
          } else {
            const primitive = facts.get(symbol, sourcePrimitiveFactKey);
            const marker = markers.get(symbol)?.type;
            if (primitive) {
              facts.set(node, sourcePrimitiveFactKey, primitive);
              facts.set(name, sourcePrimitiveFactKey, primitive);
            }
            if (marker) {
              facts.set(node, sourceMarkerFactKey, marker);
              facts.set(name, sourceMarkerFactKey, marker);
              recordType(ast, facts, node, name, marker);
            }
          }
        });
        for (const { node, marker } of structs) recordCall(ast, checker, facts, diagnostics, node, marker);
      }
    },
  };
};
