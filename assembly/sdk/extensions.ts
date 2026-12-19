import type {
  CompilerExtension, ExtensionDiagnostic, ExtensionDiagnosticWriter, ExtensionInitializeContext, SourceAnalysisContext,
  RequiredProviderModuleSpec, SourceProgramQueries,
} from "./api.js";
import { providerRegistry } from "./providers.js";
import { semanticsIdentity } from "./semantics.js";
import { argumentPassingFactKey } from "./operation-keys.js";
import { materializeExports, providerOwner } from "./provider-facts.js";
import type { syntaxReader } from "./syntax.js";
import type { workspace } from "./project.js";
import { factStore, snapshotEvidence } from "./facts.js";
import { Node } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";
import { IsSourceFile } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast_generated.js";

function planExtensions(plugins: readonly CompilerExtension[], fail: (code: number, message: string) => void) {
  const pending = new Map<string, CompilerExtension>();
  for (const plugin of plugins) {
    const { identity: registration, initialize, analyzeSource, providerExportMaterialized } = plugin;
    const { id, version, diagnosticRange } = registration;
    if (typeof id !== "string" || !id || typeof version !== "string" || !version || id === "tsts") {
      throw new TypeError("Invalid compiler extension identity");
    }
    if (id === providerOwner.identity.id || (!initialize && !analyzeSource)) {
      throw new TypeError("Unsupported compiler extension registration: " + id);
    }
    if (pending.has(id)) {
      fail(9000002, "Duplicate extension: " + id);
      continue;
    }
    if (diagnosticRange) {
      const { start, end } = diagnosticRange;
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start <= 0 || end < start
          || (start < 9100000 && end >= 9000000)) {
        fail(9000027, "Invalid diagnostic range for " + id);
      }
      for (const other of pending.values()) {
        const range = other.identity.diagnosticRange;
        if (range && start <= range.end && end >= range.start) {
          fail(9000027, "Overlapping diagnostic ranges: " + id + " and " + other.identity.id);
        }
      }
    }
    const identity = Object.freeze({
      id, version, ...(diagnosticRange ? { diagnosticRange: Object.freeze({ ...diagnosticRange }) } : {}),
    });
    const dependencies = Object.freeze({
      dependsOn: Object.freeze([...(plugin.dependencies?.dependsOn ?? [])]),
      runsAfter: Object.freeze([...(plugin.dependencies?.runsAfter ?? [])]),
    });
    pending.set(id, Object.freeze({
      identity, dependencies,
      ...(initialize ? { initialize } : {}),
      ...(providerExportMaterialized ? { providerExportMaterialized } : {}),
      ...(analyzeSource ? { analyzeSource } : {}),
    }));
  }
  for (const plugin of pending.values()) {
    for (const id of plugin.dependencies?.dependsOn ?? []) {
      if (!pending.has(id)) fail(9000003, "Missing extension dependency: " + id);
    }
  }
  const ordered = new Map<string, CompilerExtension>();
  const names = [...pending.keys()].sort();
  while (pending.size) {
    const next = names.find(id => {
      const plugin = pending.get(id);
      if (!plugin) return false;
      const { dependsOn = [], runsAfter = [] } = plugin.dependencies ?? {};
      return !dependsOn.some(name => pending.has(name)) && !runsAfter.some(name => pending.has(name));
    });
    if (!next) {
      fail(9000004, "Extension dependency cycle: " + [...pending.keys()].sort().join(", "));
      break;
    }
    const plugin = pending.get(next);
    if (!plugin) throw new Error("Missing scheduled extension");
    ordered.set(next, plugin);
    pending.delete(next);
  }
  return ordered;
}

export function prepareExtensions(
  plugins: readonly CompilerExtension[], project: ReturnType<typeof workspace>, nodes: ReturnType<typeof syntaxReader>["nodes"],
  requirements: readonly RequiredProviderModuleSpec[],
) {
  const issues: ExtensionDiagnostic[] = [];
  let failed = false;
  function fail(numericCode: number, message: string) {
    failed = true;
    issues.push(Object.freeze({
      extensionId: "tsts", extensionCode: "EXTENSION_" + numericCode, numericCode, message, category: "error",
    }));
  }
  const ordered = planExtensions(plugins, fail);
  const providers = providerRegistry(project, fail, requirements);
  const ranges = [...ordered.values()].flatMap(owner => owner.identity.diagnosticRange ?? []);
  let owns: (subject: object) => boolean = () => false;
  const store = factStore(subject => owns(subject), name => providers.document(project.resolve(name)));

  function invoke(owner: CompilerExtension, callback: (context: {
    active: () => boolean; diagnostics: ExtensionDiagnosticWriter;
  }) => void) {
    const { id, diagnosticRange } = owner.identity;
    let open = true;
    const active = () => open;
    const diagnostics: ExtensionDiagnosticWriter = {
      append(issue) {
        if (!open) throw new Error("Diagnostic writer is closed");
        const { extensionId, numericCode, extensionCode, message, category, nodeOrSpan, publicCode, identity, evidence } = issue;
        if (extensionId !== id) {
          fail(9000031, "Diagnostic writer does not own " + extensionId);
          return false;
        }
        if (!Number.isSafeInteger(numericCode) || numericCode <= 0 || (numericCode >= 9000000 && numericCode < 9100000)
            || (diagnosticRange ? numericCode < diagnosticRange.start || numericCode > diagnosticRange.end
              : ranges.some(range => numericCode >= range.start && numericCode <= range.end))) {
          fail(9000028, "Diagnostic is outside the range of " + id);
          return false;
        }
        if ("node" in issue || !extensionCode || typeof extensionCode !== "string" || typeof message !== "string"
            || publicCode !== undefined && typeof publicCode !== "string"
            || identity !== undefined && typeof identity !== "string"
            || !["error", "warning", "suggestion"].includes(category)) {
          fail(9000032, "Invalid diagnostic from " + id);
          return false;
        }
        let location = nodeOrSpan;
        if (nodeOrSpan !== undefined && !nodes.owns(nodeOrSpan)) {
          const { sourceFile, pos, end } = nodeOrSpan;
          if (!sourceFile || !nodes.owns(sourceFile) || !IsSourceFile(nodes.require(sourceFile))
              || !Number.isSafeInteger(pos) || !Number.isSafeInteger(end) || pos < 0 || pos > end
              || end > Node.End(nodes.require(sourceFile))) {
            fail(9000032, "Invalid source span from " + id);
            return false;
          }
          location = Object.freeze({ sourceFile, pos, end });
        }
        issues.push(Object.freeze({
          extensionId, extensionCode, numericCode, message, category,
          ...(publicCode !== undefined && { publicCode }), ...(identity !== undefined && { identity }),
          ...(location && { nodeOrSpan: location }), ...(evidence ? { evidence: snapshotEvidence(evidence) } : {}),
        }));
        if (category === "error") failed = true;
        return true;
      },
    };
    try {
      callback({ active, diagnostics: Object.freeze(diagnostics) });
    } finally {
      open = false;
    }
  }

  for (const owner of ordered.values()) {
    if (failed) break;
    const initialize = owner.initialize;
    if (!initialize) continue;
    try {
      invoke(owner, ({ active, diagnostics }) => {
        const registerFactResolver: ExtensionInitializeContext["registerFactResolver"] = (key, resolve) => {
          if (!active()) throw new Error("Extension registration is closed");
          if (key.extensionId !== owner.identity.id) throw new Error("Foreign fact resolver: " + key.id);
          store.register(key, resolve);
        };
        const registerSourceDeclarationProvider: ExtensionInitializeContext["registerSourceDeclarationProvider"] = provider => {
          if (!active()) throw new Error("Extension registration is closed");
          return providers.register(owner.identity.id, provider, issue => {
            let accepted = false;
            invoke(owner, scope => { accepted = scope.diagnostics.append(issue); });
            return accepted;
          });
        };
        if (initialize(Object.freeze({ registerFactResolver, registerSourceDeclarationProvider, diagnostics })) !== undefined) {
          throw new TypeError("Compiler extension initialization must be synchronous");
        }
      });
    } catch (error) {
      fail(9000007, owner.identity.id + ": " + String(error));
    }
  }

  function complete(source: SourceProgramQueries, ownsSubject: (subject: object) => boolean, checked: boolean) {
    if (!checked) return { extensionDiagnostics: Object.freeze(issues), sourceFacts: undefined };
    owns = ownsSubject;
    if (!failed) {
      try {
        invoke(providerOwner, ({ active }) => {
          const parameters = store.writer({ identity: semanticsIdentity }, active, fail);
          materializeExports(source, nodes, providers.metadata, store.writer(providerOwner, active, fail),
            (subject, mode) => parameters(subject, argumentPassingFactKey, { mode }), (id, item) => {
            const owner = ordered.get(id);
            if (!owner) throw new Error("Missing source provider owner");
            const materialized = owner.providerExportMaterialized;
            if (failed || !materialized) return;
            invoke(owner, grant => {
              const facts = Object.freeze({ set: store.writer(owner, grant.active, fail) });
              if (materialized(Object.freeze({ ...item, facts })) !== undefined) {
                throw new TypeError("Provider export callbacks must be synchronous");
              }
            });
          });
        });
      } catch (error) {
        fail(9000039, "Provider export binding: " + String(error));
      }
    }
    for (const owner of ordered.values()) {
      if (failed) break;
      const analyzeSource = owner.analyzeSource;
      if (!analyzeSource) continue;
      try {
        invoke(owner, ({ active, diagnostics }) => {
          const facts = Object.freeze({ ...store.reader(owner, active), set: store.writer(owner, active, fail) });
          const resolve: SourceAnalysisContext["factResolver"]["resolve"] = (subject, key) => {
            const found = facts.getEntry(subject, key);
            if (found) return found.value;
            const producer = ordered.get(key.extensionId);
            const compute = store.resolver(subject, key);
            if (!producer || !compute) return undefined;
            invoke(producer, ({ active, diagnostics }) => {
              const value = compute(subject, Object.freeze({ facts: store.reader(producer, active), diagnostics }));
              if (value) store.writer(producer, active, fail)(subject, key, value.value, value.evidence);
            });
            return facts.get(subject, key);
          };
          const factResolver = Object.freeze({
            resolve,
            getVirtualDeclarationDocument(name: string) {
              if (!active()) throw new Error("Source fact resolver is closed");
              return store.queries.getVirtualDeclarationDocument(name);
            },
          });
          if (analyzeSource(Object.freeze({ source, facts, diagnostics, factResolver })) !== undefined) {
            throw new TypeError("Compiler source analysis must be synchronous");
          }
        });
      } catch (error) {
        fail(9000038, owner.identity.id + ": " + String(error));
      }
    }
    return {
      extensionDiagnostics: Object.freeze(issues),
      sourceFacts: failed ? undefined : store.queries,
    };
  }

  return { providers, complete };
}
