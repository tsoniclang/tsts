import type { Diagnostic, Node, Signature, SourceFile, SourceLookup, Symbol, Type, TypeShapeQueries } from "./api.js";

export interface SourceEnvironment {
  readonly bundle: "tsonic";
  readonly libraries: readonly string[];
  readonly conditions: readonly string[];
  readonly nativeWidth?: 32 | 64;
}

export type SourceProject = {
  readonly currentDirectory: string;
  readonly useCaseSensitiveFileNames: boolean;
  readonly files: ReadonlyMap<string, string>;
  readonly environment: SourceEnvironment;
} & (
  | { readonly mode: "roots"; readonly rootFiles: readonly string[]; readonly configFileName?: never }
  | { readonly mode: "config"; readonly configFileName: string; readonly rootFiles?: never }
);

export type IntegerDomain = `${"int" | "uint"}${8 | 16 | 32 | 64 | 128}` | "nativeInt" | "nativeUint";
export type NumericDomain = IntegerDomain | "float16" | "float32" | "float64" | "bigint" | "decimal";
export type SourceDomain = NumericDomain | "char" | "string" | "boolean" | "absence";

export interface SourceBinding {
  readonly symbol: Symbol;
  readonly declaration: Node;
  readonly declarations: readonly Node[];
  readonly aliases: readonly Node[];
}

export interface SourceArgument {
  readonly parameter: Type;
  readonly argument: Type;
}

declare const checkedContext: unique symbol;
export interface SourceContext {
  readonly [checkedContext]: true;
  readonly definition: Node;
  readonly kind: "definition" | "application";
  readonly substitutions: readonly SourceArgument[];
}

export interface SelectedCall {
  readonly declaration: Node;
  readonly signature: Signature;
  readonly parameters: readonly Type[];
  readonly arguments: readonly Node[];
  readonly result: Type;
  readonly body: SourceContext | undefined;
}

export type NumericOperator = "+" | "-" | "*" | "/" | "%" | "**" | "&" | "|" | "^" | "<<" | ">>" | ">>>"
  | "<" | "<=" | ">" | ">=" | "===" | "!==" | "==" | "!=";

export type SourceOperation =
  | { readonly kind: "literal"; readonly spelling: string }
  | { readonly kind: "conversion"; readonly domain: NumericDomain; readonly call: SelectedCall }
  | { readonly kind: "invocation"; readonly call: SelectedCall }
  | { readonly kind: "construction"; readonly call: SelectedCall }
  | { readonly kind: "binary"; readonly operator: NumericOperator; readonly domain: NumericDomain;
      readonly left: Node; readonly right: Node }
  | { readonly kind: "unary"; readonly operator: "+" | "-" | "~"; readonly domain: NumericDomain; readonly operand: Node }
  | { readonly kind: "reference"; readonly binding: SourceBinding }
  | { readonly kind: "type"; readonly binding: SourceBinding | undefined };

export interface CheckedUse {
  readonly node: Node;
  readonly context: SourceContext;
  readonly type: Type;
  readonly operation: SourceOperation;
}

export interface SourceReader {
  contexts(node: Node): readonly SourceContext[];
  read(node: Node, context?: SourceContext): CheckedUse | undefined;
  domain(type: Type): SourceDomain | undefined;
  typeToString(type: Type): string;
  readonly typeShape: Omit<TypeShapeQueries, "getConstantValue">;
}

export interface CheckedFile extends SourceReader {
  readonly sourceFile: SourceFile;
  readonly ast: SourceLookup["ast"];
}

export interface TsonicProgram extends SourceLookup, SourceReader {
  readonly roots: readonly SourceFile[];
  readonly sourceFiles: readonly SourceFile[];
  readonly diagnostics: readonly Diagnostic[];
  getSourceFileQueries(file: SourceFile): CheckedFile;
}

export interface SourceStop {
  readonly kind: "environment" | "implementation" | "limit";
  readonly requirement: string;
  readonly site: Node | undefined;
  readonly fileName: string | undefined;
  readonly loc: { readonly pos: number; readonly end: number };
  readonly chain: readonly Node[];
}

export type TsonicOutcome =
  | { readonly kind: "invalid-request"; readonly field: string; readonly reason: string }
  | { readonly kind: "rejected"; readonly diagnostics: readonly Diagnostic[] }
  | { readonly kind: "blocked"; readonly stop: SourceStop; readonly diagnostics: readonly Diagnostic[] }
  | { readonly kind: "accepted"; readonly program: TsonicProgram };

export declare function checkTsonicProject(project: SourceProject): TsonicOutcome;
