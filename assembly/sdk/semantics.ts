import type { CompilerExtension, Node, SourceProgramQueries, SymbolReference } from "./api.js";
import type {
  SourceCallMarkerDeclaration, SourcePrimitiveFact, SourceSemanticsModule, SourceTypeMarkerDeclaration,
} from "./declarations.js";
import { defineExtensionFactKey } from "./facts.js";

export const sourceSemanticsExtensionId = "tsts.source-semantics";

export const sourcePrimitiveFactKey = defineExtensionFactKey<SourcePrimitiveFact>({
  extensionId: sourceSemanticsExtensionId,
  name: "sourcePrimitive",
  snapshot: fact => Object.freeze({ ...fact }),
  equals: (left, right) => left.kind === right.kind && left.runtimeBase === right.runtimeBase
    && left.signed === right.signed && left.width === right.width,
});

export const sourceCallMarkerFactKey = defineExtensionFactKey<SourceCallMarkerDeclaration>({
  extensionId: sourceSemanticsExtensionId,
  name: "sourceCallMarker",
  snapshot: marker => Object.freeze({ ...marker }),
  equals: (left, right) => left.marker === right.marker && left.exportName === right.exportName,
});

export const sourceTypeMarkerFactKey = defineExtensionFactKey<SourceTypeMarkerDeclaration>({
  extensionId: sourceSemanticsExtensionId,
  name: "sourceTypeMarker",
  snapshot: marker => Object.freeze({ ...marker }),
  equals: (left, right) => left.marker === right.marker && left.exportName === right.exportName,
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
    identity: { id: sourceSemanticsExtensionId, version: "1.0.0" },
    analyzeSource({ source, facts }) {
      const registered = new WeakMap<SymbolReference, SourceSemanticsModule>();
      for (const file of source.sourceFiles) {
        const { ast, checker } = source.getSourceFileQueries(file);
        for (const node of ast.imports(file)) {
          const selected = selectedModule(source, node, modules);
          if (!selected) continue;
          const symbol = checker.getSymbolAtLocation(node);
          if (!symbol || registered.get(symbol) === selected) continue;
          if (registered.has(symbol)) throw new Error("Conflicting module registrations: " + selected.moduleSpecifier);
          registered.set(symbol, selected);
          const table = new Map(checker.getExportsOfModule(symbol).map(entry => [entry.name, entry.symbol]));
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
            } else if (entry.kind === "type-marker") {
              facts.set(target, sourceTypeMarkerFactKey, entry);
            } else {
              facts.set(target, sourceCallMarkerFactKey, entry);
            }
          }
        }
      }
      for (const file of source.sourceFiles) {
        const { ast, checker } = source.getSourceFileQueries(file);
        visit(source, file, node => {
          const call = ast.is.IsCallExpression(node);
          if (!call && !ast.is.IsTypeReferenceNode(node) && !ast.is.IsImportTypeNode(node)) return;
          const name = call ? ast.callee(node) : ast.typeReferenceName(node);
          const reference = name && checker.getSymbolAtLocation(name);
          const symbol = reference && checker.getAliasedSymbol(reference);
          if (!symbol) return;
          if (call) {
            const marker = facts.get(symbol, sourceCallMarkerFactKey);
            if (marker) facts.set(node, sourceCallMarkerFactKey, marker);
          } else {
            const primitive = facts.get(symbol, sourcePrimitiveFactKey);
            const marker = facts.get(symbol, sourceTypeMarkerFactKey);
            if (primitive && marker) throw new Error("Incompatible type roles on one resolved declaration");
            if (primitive) facts.set(node, sourcePrimitiveFactKey, primitive);
            if (marker) facts.set(node, sourceTypeMarkerFactKey, marker);
          }
        });
      }
    },
  };
};
