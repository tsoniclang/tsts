import { RuntimeSlice } from "@gotots/runtime/slice.js";
import { fromHostString, toHostString } from "@gotots/gostdlib/internal/portable/utf8/codec.js";
import { propertyLocation } from "@tsonic/typescript-runtime";
import { $goInterfaceAdapter$PointerTo_Named___go_module$DefaultResolver as Resolver } from "../support/interface-adapters/packages/__go_module.js";
import { NewResolver, type ResolverOptions } from "../modules/github.com/microsoft/!type!script/tsc/internal/module/resolver.js";
import { ResolvedModule, PackageId } from "../modules/github.com/microsoft/!type!script/tsc/internal/module/types.js";
import { ModuleKindNone, ModuleKindCommonJS } from "../modules/github.com/microsoft/!type!script/tsc/internal/core/options_generated.js";
import { CaseSensitivity_PathKey } from "../modules/github.com/microsoft/!type!script/tsc/internal/tspath/path.js";
import type { RootedFilePath } from "../modules/github.com/microsoft/!type!script/tsc/internal/tspath/rooted_path.js";
import type { workspace } from "./project.js";
import type { ExtensionDiagnostic, ExtensionDiagnosticWriter, RequiredProviderModuleSpec } from "./api.js";
import {
  TstsSourceProviderContractVersion, type ProviderDocument, type SourceDeclarationProvider,
  type ProviderModuleContext, type ProviderModuleResolution,
} from "./provider-api.js";
import { providerDeclarationClosureLimits as limits } from "./provider-limits.js";
import { validateProviderDeclarationModelGraph } from "./model-graph.js";
import { validateProviderDeclarationModel } from "./model-contract.js";
import { renderProviderDeclarationModel } from "./model-render.js";
import type { ProviderVirtualCompilerMetadata } from "./model-markers.js";
import { snapshotEvidence } from "./facts.js";

interface RegisteredProvider {
  readonly provider: SourceDeclarationProvider;
  readonly registrarExtensionId: string;
  diagnostic(issue: ExtensionDiagnostic): void;
}

function moduleResolution(
  specifier: string, result: ProviderModuleResolution,
): ProviderModuleResolution {
  const { kind, moduleSpecifier, virtualFileName, providerModuleId, packageName, packageVersion, evidence } = result;
  if (kind !== "virtual" || moduleSpecifier !== specifier || typeof providerModuleId !== "string" || !providerModuleId
      || typeof virtualFileName !== "string" || !/^tsts-provider:\/\/[^/]+\/.+\.d\.ts$/.test(virtualFileName)
      || /[\\?#\0]|\/\.\.?\//.test(virtualFileName)
      || (packageName !== undefined && (typeof packageName !== "string" || !packageName))
      || (packageVersion !== undefined && (!packageName || typeof packageVersion !== "string" || !packageVersion))) {
    throw new Error("Invalid provider resolution for " + specifier);
  }
  return Object.freeze({
    kind, moduleSpecifier, providerModuleId, virtualFileName,
    ...(packageName ? { packageName } : {}), ...(packageVersion ? { packageVersion } : {}),
    ...(evidence ? { evidence: snapshotEvidence(evidence) } : {}),
  });
}

function requiredPrefixes(requirements: readonly RequiredProviderModuleSpec[]) {
  const contracts = new Map<string, RequiredProviderModuleSpec>();
  for (const { specifierPrefix, providerId, message } of requirements) {
    if (!specifierPrefix || typeof specifierPrefix !== "string"
        || providerId !== undefined && (!providerId || typeof providerId !== "string")
        || message !== undefined && typeof message !== "string") {
      throw new TypeError("Invalid required module provider");
    }
    const prior = contracts.get(specifierPrefix);
    if (prior && (prior.providerId !== providerId || prior.message !== message)) {
      throw new TypeError("Conflicting provider requirements on " + specifierPrefix);
    }
    contracts.set(specifierPrefix, {
      specifierPrefix, ...(providerId && { providerId }), ...(message !== undefined && { message }),
    });
  }
  return [...contracts.values()].sort((left, right) => right.specifierPrefix.length - left.specifierPrefix.length);
}

export function providerRegistry(project: ReturnType<typeof workspace>, fail: (code: number, message: string) => void,
  requirements: readonly RequiredProviderModuleSpec[]) {
  const prefixes = requiredPrefixes(requirements);
  const providers = new Map<string, RegisteredProvider>();
  const documents = new Map<string, ProviderDocument>();
  const metadata = new WeakMap<ProviderDocument, ProviderVirtualCompilerMetadata>();
  const files = new Map<string, RootedFilePath>();
  let exportCount = 0;
  let physicalNodes = 0;
  let physicalUnits = 0;
  let expandedNodes = 0;
  let expandedUnits = 0;
  let units = 0;

  function register(registrarExtensionId: string, target: SourceDeclarationProvider, report: ExtensionDiagnosticWriter["append"]) {
    const { identity, declarationMaterialization, ownsModule, resolveModule, getDeclarationModel } = target;
    const { id, version, extensionContractVersion, displayName, configHash } = identity;
    if (typeof id !== "string" || !id || typeof version !== "string" || !version
        || extensionContractVersion !== TstsSourceProviderContractVersion
        || declarationMaterialization !== "complete" || providers.has(id)
        || typeof ownsModule !== "function" || typeof resolveModule !== "function" || typeof getDeclarationModel !== "function") {
      throw new TypeError("Invalid or duplicate complete source provider: " + id);
    }
    const provider = Object.freeze({
      identity: Object.freeze({
        id, version, extensionContractVersion,
        ...(displayName !== undefined ? { displayName } : {}), ...(configHash !== undefined ? { configHash } : {}),
      }),
      declarationMaterialization, ownsModule, resolveModule, getDeclarationModel,
    });
    providers.set(id, { provider, registrarExtensionId, diagnostic: report });
    return true;
  }

  function select(specifier: string, context: ProviderModuleContext) {
    let selected: RegisteredProvider | undefined;
    for (const registration of providers.values()) {
      const ownership = registration.provider.ownsModule(specifier, context);
      if (ownership.kind === "unowned") continue;
      if (ownership.kind === "reject") {
        registration.diagnostic(ownership.diagnostic);
        return false;
      }
      if (ownership.kind !== "owned") throw new Error("Invalid provider ownership");
      if (selected) throw new Error("Competing source providers for " + specifier);
      selected = registration;
    }
    const required = prefixes.find(item => specifier.startsWith(item.specifierPrefix));
    if (required && !selected) {
      fail(9000022, required.message ?? "Missing source provider for " + specifier);
      return false;
    }
    if (required?.providerId && required.providerId !== selected?.provider.identity.id) {
      fail(9000016, "Wrong source provider for " + specifier + "; required " + required.providerId);
      return false;
    }
    return selected;
  }

  function materialize(registration: RegisteredProvider, specifier: string, context: ProviderModuleContext) {
    const { provider, registrarExtensionId } = registration;
    const response = provider.resolveModule(specifier, context);
    if (!("kind" in response)) {
      registration.diagnostic(response);
      return undefined;
    }
    const resolution = moduleResolution(specifier, response);
    const identity = JSON.stringify([provider.identity.id, resolution.providerModuleId]);
    const current = files.get(identity);
    if (current) {
      const prior = documents.get(project.pathKey(current));
      if (!prior || prior.moduleSpecifier !== resolution.moduleSpecifier || prior.virtualFileName !== resolution.virtualFileName
          || prior.packageName !== resolution.packageName || prior.packageVersion !== resolution.packageVersion) {
        throw new Error("Conflicting provider module identity for " + specifier);
      }
      return current;
    }

    if (files.size >= limits.maxCandidates) throw new Error("Provider module limit exceeded");
    const model = provider.getDeclarationModel(resolution, Object.freeze({
      context, materialization: Object.freeze({ kind: "complete" }),
    }));
    if ("extensionId" in model) {
      registration.diagnostic(model);
      return undefined;
    }
    const graph = validateProviderDeclarationModelGraph(model);
    if (graph.kind === "invalid") throw new Error("Invalid provider data at " + graph.path + ": " + graph.reason);
    const { metrics } = graph;
    physicalNodes += metrics.physicalNodeAndArrayEntryCount;
    physicalUnits += metrics.physicalScalarCodeUnitCount;
    expandedNodes += metrics.expandedSemanticNodeAndArrayEntryCount;
    expandedUnits += metrics.expandedSemanticScalarCodeUnitCount;
    exportCount += graph.model.exports.length;
    if (physicalNodes > limits.maxSnapshottedInputNodeAndCollectionEntries
        || physicalUnits > limits.maxSnapshottedInputScalarCodeUnits
        || expandedNodes > limits.maxExpandedSemanticNodeAndArrayEntries
        || expandedUnits > limits.maxExpandedSemanticScalarCodeUnits || exportCount > limits.maxExports) {
      throw new Error("Provider declaration limit exceeded");
    }
    const failure = validateProviderDeclarationModel(graph.model, resolution);
    if (failure) throw new Error(failure.reason + " at " + failure.path);
    const { sourceText, compilerMetadata } = renderProviderDeclarationModel(graph.model);
    units += sourceText.length;
    if (units > limits.maxDeclarationSourceCodeUnits) throw new Error("Provider source limit exceeded");
    const path = project.resolve(resolution.virtualFileName);
    if (toHostString(path.AsString()) !== resolution.virtualFileName) throw new Error("Noncanonical provider path");
    project.install(resolution.virtualFileName, sourceText);
    const document = Object.freeze({
      provider: provider.identity, registrarExtensionId, ...resolution, declarationModel: graph.model, sourceText,
    });
    documents.set(project.pathKey(path), document);
    metadata.set(document, compilerMetadata);
    files.set(identity, path);
    return path;
  }

  function resolve(specifier: string, context: ProviderModuleContext) {
    try {
      if (specifier.startsWith("tsts-provider://")) throw new Error("Private provider path is not an import");
      const registration = select(specifier, context);
      if (registration === undefined) return undefined;
      if (registration) {
        const path = materialize(registration, specifier, context);
        if (path) {
          const record = documents.get(project.pathKey(path));
          if (!record) throw new Error("Missing source provider document");
          return { path, identity: record };
        }
      }
    } catch (error) {
      fail(9000012, "Source provider for " + specifier + ": " + String(error));
    }
    return null;
  }

  return {
    register,
    metadata: (document: ProviderDocument) => metadata.get(document),
    document: (path: RootedFilePath) => documents.get(project.pathKey(path)),
    resolver: () => providers.size || prefixes.length ? sourceResolver(project, resolve) : undefined,
  };
}

interface SelectedDocument {
  readonly path: RootedFilePath;
  readonly identity: Pick<ProviderModuleResolution, "packageName" | "packageVersion" | "providerModuleId">;
}

export function sourceResolver(
  project: ReturnType<typeof workspace>,
  select: (specifier: string, context: ProviderModuleContext) => SelectedDocument | null | undefined,
) {
  class SourceResolver extends Resolver {
    private resolveProvider(name: Parameters<Resolver["ResolveModuleName"]>[0], containing: string | undefined,
      mode: Parameters<Resolver["ResolveModuleName"]>[2]): ReturnType<Resolver["ResolveModuleName"]> | undefined {
      const specifier = toHostString(name);
      const context: ProviderModuleContext = Object.freeze({
        ...(containing === undefined ? {} : { containingFile: containing }),
        resolutionMode: mode === ModuleKindNone ? "none" : mode === ModuleKindCommonJS ? "require" : "import",
      });
      const document = select(specifier, context);
      if (document === undefined) return undefined;
      const resolved = ResolvedModule.$zero();
      if (document !== null) {
        const { path, identity } = document;
        resolved.ResolvedFileName = path;
        resolved.ResolvedPath = CaseSensitivity_PathKey(project.sensitivity, path.AsPath());
        resolved.Extension = fromHostString(".d.ts");
        resolved.IsExternalLibraryImport = true;
        resolved.IsCustomResolution = true;
        if (identity.packageName) {
          const pkg = PackageId.$zero();
          pkg.Name = fromHostString(identity.packageName);
          pkg.Version = fromHostString(identity.packageVersion ?? "");
          pkg.SubModuleName = fromHostString(identity.providerModuleId);
          resolved.PackageId = pkg;
        }
      }
      return [propertyLocation({ resolved }, "resolved"), RuntimeSlice.nil(), undefined];
    }

    override ResolveModuleName(...args: Parameters<Resolver["ResolveModuleName"]>) {
      return this.resolveProvider(args[0], toHostString(args[1].AsString()), args[2]) ?? super.ResolveModuleName(...args);
    }
    override ResolveModuleNameFromDirectory(...args: Parameters<Resolver["ResolveModuleNameFromDirectory"]>) {
      return this.resolveProvider(args[0], undefined, args[2]) ?? super.ResolveModuleNameFromDirectory(...args);
    }
  }

  return (options: ResolverOptions) => new SourceResolver(NewResolver(options));
}
