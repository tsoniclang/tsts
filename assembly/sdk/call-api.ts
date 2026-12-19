import type { Node, Signature, Symbol, Type } from "./api.js";

export interface ResolvedCallSourceValueEvidence {
  readonly expression: Node;
  readonly type: Type;
  readonly symbol?: Symbol;
  readonly declaration?: Node;
  readonly selectedSymbol?: Symbol;
  readonly selectedDeclaration?: Node;
  readonly authoredTypeNode?: Node;
}

export type ResolvedCallCalleeAccessEvidence =
  | {
      readonly kind: "property";
      readonly expression: Node;
      readonly receiver: ResolvedCallSourceValueEvidence;
      readonly resultType: Type;
      readonly symbol?: Symbol;
      readonly declaration?: Node;
      readonly selectedSymbol?: Symbol;
      readonly selectedDeclaration?: Node;
    }
  | {
      readonly kind: "element";
      readonly expression: Node;
      readonly receiver: ResolvedCallSourceValueEvidence;
      readonly argument: ResolvedCallSourceValueEvidence;
      readonly resultType: Type;
      readonly selectedElementIndex?: number;
      readonly symbol?: Symbol;
      readonly declaration?: Node;
      readonly selectedSymbol?: Symbol;
      readonly selectedDeclaration?: Node;
    };

export interface ResolvedCallArgumentEvidence {
  readonly sourceArgumentIndex: number;
  readonly effectiveArgumentIndex: number;
  readonly sourceForm: "value" | "spread-element" | "spread-sequence";
  readonly spreadElementIndex?: number;
  readonly sourceParameterIndex: number;
  readonly sourceParameterForm: "parameter" | "rest-element" | "rest-sequence";
  readonly selectedArgumentType: Type;
  readonly selectedParameterType: Type;
}

export interface ResolvedCallSelectedMethodTypeArgumentEvidence {
  readonly typeParameterName: string;
  readonly typeParameter: Type;
  readonly selectedType: Type;
  readonly explicitTypeNode?: Node;
}

export interface ResolvedCallSelectedSignatureParameterEvidence {
  readonly parameterIndex: number;
  readonly parameterName: string;
  readonly parameterSymbol: Symbol;
  readonly parameterDeclaration?: Node;
  readonly selectedType: Type;
  readonly authoredTypeNode?: Node;
  readonly acceptsOmission: boolean;
  readonly rest: boolean;
}

export interface ResolvedSourceCallInfo {
  readonly outcome: "applicable" | "untyped";
  readonly call: Node;
  readonly optionalChain: boolean;
  readonly selectedSignature: Signature;
  readonly sourceSelectedSignatureKind: "resolved" | "untyped";
  readonly sourceSelectedMethodTypeArguments?: readonly ResolvedCallSelectedMethodTypeArgumentEvidence[];
  readonly sourceSelectedSignatureParameters: readonly ResolvedCallSelectedSignatureParameterEvidence[];
  readonly sourceCallee: ResolvedCallSourceValueEvidence;
  readonly sourceArguments: readonly ResolvedCallSourceValueEvidence[];
  readonly sourceArgumentBindings: readonly ResolvedCallArgumentEvidence[];
  readonly sourceReceiver?: ResolvedCallSourceValueEvidence;
  readonly sourceCalleeAccess?: ResolvedCallCalleeAccessEvidence;
  readonly sourceResultType: Type;
}
