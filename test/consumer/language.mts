import { checkTsonicProject, type SourceProject, type TsonicProgram } from "@tsoniclang/tsts";

const entry = "/app/main.ts";
const request: SourceProject = {
  mode: "roots", currentDirectory: "/app", useCaseSensitiveFileNames: true, rootFiles: [entry],
  environment: { bundle: "tsonic", libraries: ["es2022"], conditions: [] },
  files: new Map([[entry, 'import { int32 } from "@tsonic/types"; export const answer = int32(42);']]),
};

function inspect(program: TsonicProgram) {
  const file = program.getSourceFile(entry);
  if (!file || program.ast.isDeclarationFile(file)) throw new Error("Missing implementation");
  const view = program.getSourceFileQueries(file);
  const pending = [...view.ast.statements(file)];
  for (const node of pending) {
    view.ast.forEachChild(node, child => pending.push(child));
    const use = view.read(node);
    if (use?.operation.kind !== "conversion") continue;
    if (program.domain(use.type) !== "int32" || program.read(node, use.context) !== use) {
      throw new Error("Crossed the source application");
    }
    return;
  }
  throw new Error("No native conversion");
}

const result = checkTsonicProject(request);
switch (result.kind) {
  case "accepted": inspect(result.program); break;
  case "invalid-request": throw new Error(result.field);
  case "blocked": throw new Error(result.stop.requirement);
  case "rejected": throw new Error(result.diagnostics.map(item => item.code).join(","));
  default: result satisfies never;
}
