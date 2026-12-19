import { workspace } from "./project.js";
import { scalarDocument } from "../language/scalars.js";
import type { SourceEnvironment, SourceProject, TsonicOutcome } from "./tsonic-api.js";
import type { Project } from "./api.js";

function invalid(field: string, reason: string): Extract<TsonicOutcome, { kind: "invalid-request" }> {
  return { kind: "invalid-request", field, reason };
}

function absolute(name: string) {
  return typeof name === "string" && !name.includes("\0") && /^(?:[\\/]|[a-zA-Z]:[\\/])/.test(name);
}

function strings(names: readonly string[]) {
  return Array.isArray(names) && Array.from(names).every(name => typeof name === "string");
}

function extra(input: object, fields: readonly string[]) {
  return Reflect.ownKeys(input).find(key => typeof key !== "string" || !fields.includes(key));
}

export function sourceProject(input: SourceProject) {
  if (!input || typeof input !== "object") return invalid("project", "Expected a source project");
  const { mode, currentDirectory, useCaseSensitiveFileNames, files, environment } = input;
  if (mode !== "roots" && mode !== "config") return invalid("mode", "Expected roots or config");
  const unwanted = extra(input, [
    "mode", "currentDirectory", "useCaseSensitiveFileNames", "files", "environment",
    mode === "roots" ? "rootFiles" : "configFileName",
  ]);
  if (unwanted !== undefined) return invalid(String(unwanted), "Not a source project field");
  if (!absolute(currentDirectory)) return invalid("currentDirectory", "Expected an absolute working directory");
  if (typeof useCaseSensitiveFileNames !== "boolean") return invalid("useCaseSensitiveFileNames", "Expected a boolean");
  if (!(files instanceof Map)) return invalid("files", "Expected an absolute source map");
  if (!environment || typeof environment !== "object") return invalid("environment", "Expected a source environment");
  const field = extra(environment, ["bundle", "libraries", "conditions", "nativeWidth"]);
  if (field !== undefined) return invalid("environment." + String(field), "Unexpected source capability");
  const { bundle, libraries, conditions, nativeWidth } = environment;
  if (bundle !== "tsonic") return invalid("environment.bundle", "Unknown declaration bundle");
  if (!strings(libraries)) return invalid("environment.libraries", "Expected the selected library names");
  if (!strings(conditions)) return invalid("environment.conditions", "Expected package resolution conditions");
  if (nativeWidth !== undefined && nativeWidth !== 32 && nativeWidth !== 64) {
    return invalid("environment.nativeWidth", "Expected 32 or 64 bits");
  }
  const selected: SourceEnvironment = {
    bundle, libraries: [...libraries], conditions: [...conditions], ...(nativeWidth === undefined ? {} : { nativeWidth }),
  };
  const base = { currentDirectory, useCaseSensitiveFileNames, files: new Map<string, string>(), includeBundledLibraries: true };
  const project = workspace(base);
  const key = (path: string) => project.pathKey(project.resolve(path));
  const reserved = key(scalarDocument.path);
  const installed = new Set<string>();
  for (const [name, source] of files) {
    if (!absolute(name) || typeof source !== "string") return invalid("files", "Expected absolute paths and source text");
    const canonical = key(name);
    if (canonical === reserved || installed.has(canonical)) return invalid("files", "Reserved or duplicate path " + name);
    installed.add(canonical);
    project.install(name, source);
  }
  let config: Project;
  if (mode === "roots") {
    const roots = input.rootFiles;
    if (!strings(roots) || !Array.from(roots).every(absolute)) return invalid("rootFiles", "Expected absolute root paths");
    config = {
      ...base, rootFiles: [...roots],
      compilerOptions: {
        strict: true, exactOptionalPropertyTypes: true, noUncheckedIndexedAccess: true,
        moduleResolution: "bundler", customConditions: selected.conditions,
        types: [], lib: selected.libraries,
      },
    };
  } else {
    const name = input.configFileName;
    if (!absolute(name) || !installed.has(key(name))) return invalid("configFileName", "Expected a supplied project file");
    config = { ...base, configFileName: name };
  }
  return { kind: "selected" as const, project, config, environment: selected };
}
