import assert from "node:assert/strict";
import { checkProject, createSourceSemanticsExtension } from "@tsoniclang/tsts";
import { createTsonicCoreSourceExtension, tsonicCoreSourceSemanticsModules } from "@tsonic/source-core";
import { createTargetSourceProgram } from "@tsonic/target-api/source";
import { prepareTypeScriptLowering, canonicalTypeScriptOptimizationProfile } from "@tsonic/target-typescript";

assert.equal(import.meta.resolve("@tsoniclang/tsts"), new URL("./node_modules/@tsoniclang/tsts/dist/index.js", import.meta.url).href);

const result = checkProject({
  currentDirectory: "/app", useCaseSensitiveFileNames: true, includeBundledLibraries: true,
  files: new Map([
    ["/app/main.ts", 'import { pointer } from "./service.js"; export const value = pointer();'],
    ["/app/service.d.ts", 'import type { RawPointer } from "@tsonic/core/types.js"; export declare function pointer(): RawPointer | undefined;'],
  ]),
  rootFiles: ["/app/main.ts"],
  compilerOptions: { strict: true, target: "es2022", module: "esnext", moduleResolution: "bundler" },
  extensions: [
    createSourceSemanticsExtension({ modules: tsonicCoreSourceSemanticsModules() }),
    createTsonicCoreSourceExtension(),
  ],
});
assert.equal(result.kind, "program");
assert.deepEqual(result.program.diagnostics.map(problem => problem.code), []);
assert.deepEqual(result.program.extensionDiagnostics.map(problem => problem.extensionCode), []);
const source = createTargetSourceProgram(result.program);
const main = result.program.getSourceFile("/app/main.ts");
const declaration = result.program.getSourceFile("/app/service.d.ts");
assert.equal(source.ast.isDeclarationFile(main), false);
assert.equal(source.ast.isDeclarationFile(declaration), true);
const lower = files => prepareTypeScriptLowering(source, files, canonicalTypeScriptOptimizationProfile(),
  file => source.documents.forFile(file).identity);
assert.equal(lower([main, declaration]).kind, "ready");
assert.throws(() => lower([main]), /selected declaration once/u);
