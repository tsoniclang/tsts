import { toHostString } from "@gotots/gostdlib/internal/portable/utf8/codec.js";
import { SourceFile } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";
import { GetSourceFileOfNode } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/utilities.js";
import { ParsedCommandLine } from "../modules/github.com/microsoft/!type!script/tsc/internal/tsoptions/parsedcommandline.js";
import { applications } from "../language/applications.js";
import { scalarDocument, scalarRegistry } from "../language/scalars.js";
import { sourceOperations } from "../language/operations.js";
import { sourceProject } from "./source-project.js";
import { openProgram } from "./program.js";
import { sourceReader } from "./source-reader.js";
import { sourceResolver } from "./providers.js";
import { collect } from "./references.js";
import { syntaxReader, type NodeRef } from "./syntax.js";
import { publishDiagnostic } from "./diagnostics.js";
import type { checkTsonicProject as Check, SourceStop } from "./tsonic-api.js";
import type { SourceFile as PublicFile } from "./api.js";

export const checkTsonicProject: typeof Check = input => {
  const request = sourceProject(input);
  if (request.kind !== "selected") return request;
  const { project, environment } = request;
  const tree = syntaxReader();
  const { errors, config } = project.parse(request.config);
  if (!config) return { kind: "rejected", diagnostics: Object.freeze(collect(errors).map(publishDiagnostic(tree))) };

  let stop: SourceStop | undefined;
  function block(kind: SourceStop["kind"], site: NodeRef, requirement: string, chain: readonly NodeRef[]) {
    if (stop) return;
    const node = tree.nodes.publish(site);
    const file = GetSourceFileOfNode(site);
    const range = tree.ast.authoredRange(node);
    stop = Object.freeze({
      kind, requirement, site: node,
      fileName: file && toHostString(SourceFile.FileName(file).AsString()),
      loc: Object.freeze(range.kind === "authored" ? { pos: range.start, end: range.end } : { pos: 0, end: 0 }),
      chain: Object.freeze(chain.map(tree.nodes.publish)),
    });
  }

  const path = project.resolve(scalarDocument.path);
  const key = project.pathKey(path);
  let installed = false;
  const resolver = sourceResolver(project, specifier => {
    if (specifier !== scalarDocument.specifier) return specifier.startsWith("tsts-language:") ? null : undefined;
    if (!installed) {
      project.install(scalarDocument.path, scalarDocument.text);
      installed = true;
    }
    return { path, identity: {
      packageName: scalarDocument.specifier, packageVersion: environment.bundle, providerModuleId: "index.d.ts",
    } };
  });
  const registry = scalarRegistry(file => installed && project.pathKey(SourceFile.FileName(file)) === key);
  const operations = sourceOperations(registry, environment, (site, fact) => block("environment", site, fact, [site]));
  const session = openProgram(project, config, tree, resolver, () => undefined, operations.language);
  const { common, sourceFiles } = session;
  const diagnostics = Object.freeze(session.diagnostics);
  if (stop) return { kind: "blocked", stop, diagnostics };
  if (diagnostics.some(issue => issue.category === 1)) return { kind: "rejected", diagnostics };
  if (!session.checkedTypes) throw new Error("The source profile requires a complete type check");

  const roots: PublicFile[] = [];
  const names = ParsedCommandLine.FileNames(config);
  for (let index = 0; index < names.length; index++) {
    const root = common.getSourceFile(toHostString(names.get(index)));
    if (!root) throw new Error("Accepted project lost a selected root");
    roots.push(root);
  }
  const inputs = sourceFiles.filter(file => !tree.ast.isDeclarationFile(file));
  const graph = applications(session.checker, inputs.map(tree.nodes.require),
    (site, resource, chain) => block("limit", site, resource, chain));
  if (stop) return { kind: "blocked", stop, diagnostics };
  const reader = sourceReader(session, tree, registry, graph, operations);
  const program = Object.freeze({ ...common, ...reader, sourceFiles, roots: Object.freeze(roots), diagnostics });
  return { kind: "accepted", program };
};
