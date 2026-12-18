import type { AstReader, CheckedSourceProgram, SourceFile, Node } from "./api.js";
import type { NodeList, ModifierList } from "./syntax-api.js";
import type { SyntaxFactory } from "./syntax-factory-api.js";

export interface TargetAstEncodingLimits {
  readonly maximumNodeRows: number;
  readonly maximumDepth: number;
  readonly maximumStringCount: number;
  readonly maximumStringBytes: number;
  readonly maximumSingleStringBytes: number;
  readonly maximumExtendedWords: number;
  readonly maximumStructuredBytes: number;
  readonly maximumEncodedBytes: number;
}

export declare const defaultTargetAstEncodingLimits: TargetAstEncodingLimits;

export declare class TargetAstEncodingError extends Error {}

export interface TargetFactory extends SyntaxFactory {
  readonly ast: AstReader;
  createNodeList(nodes: readonly Node[]): NodeList;
  createModifierList(nodes: readonly Node[]): ModifierList;
}

export type TargetRewrite = (original: Node, updated: Node, factory: TargetFactory) => Node | undefined;

export interface TargetAst {
  transform(file: SourceFile, rewrite: TargetRewrite): SourceFile;
  encode(file: SourceFile, limits?: TargetAstEncodingLimits): Uint8Array;
}

export declare function createTargetAst(program: CheckedSourceProgram): TargetAst;
