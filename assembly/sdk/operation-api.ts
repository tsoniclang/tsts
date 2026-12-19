import type { ExtensionFactKey, Node, Symbol, Type } from "./api.js";
import type { ArgumentPassingMode } from "./declarations.js";

export type SourcePointerMutability = "readonly" | "readwrite" | "unspecified";

export interface ArgumentPassingFact {
  readonly mode: ArgumentPassingMode;
  readonly storageExpression?: Node;
}

export interface FunctionPointerFact {
  readonly parameters: readonly Node[];
  readonly result: Node;
  readonly abi: readonly string[];
}

export interface PointerFact {
  readonly pointee: Node;
  readonly mutability: SourcePointerMutability;
}

export interface RawPointerFact {
  readonly representation: "opaque-identity";
}

interface PointerOperationFactBase {
  readonly call: Node;
  readonly pointeeType: Type;
  readonly explicitPointeeTypeNode?: Node;
  readonly resultType: Type;
}

export type PointerOperationFact = PointerOperationFactBase &
  (
    | {
      readonly operation: "address-of";
      readonly storageExpression: Node;
      readonly storageType: Type;
      readonly storageSymbol?: Symbol;
      readonly storageDeclaration?: Node;
      readonly locationIdentity: Node;
    }
  | {
      readonly operation: "allocate";
      readonly initialExpression: Node;
      readonly initialType: Type;
      readonly locationIdentity: Node;
    }
  | {
      readonly operation: "load";
      readonly pointerExpression: Node;
      readonly pointerType: Type;
    }
  | {
      readonly operation: "store";
      readonly pointerExpression: Node;
      readonly pointerType: Type;
      readonly valueExpression: Node;
      readonly valueType: Type;
    }
  | {
      readonly operation: "equal-pointer";
      readonly leftExpression: Node;
      readonly leftType: Type;
      readonly rightExpression: Node;
      readonly rightType: Type;
    }
  | {
      readonly operation: "hash-pointer";
      readonly pointerExpression: Node;
      readonly pointerType: Type;
    }
  | {
      readonly operation: "bind-pointer";
      readonly identityExpression: Node;
      readonly identityType: Type;
      readonly readExpression: Node;
      readonly readType: Type;
      readonly writeExpression: Node;
      readonly writeType: Type;
      readonly locationIdentity: Node;
    }
  | {
      readonly operation: "project-pointer";
      readonly sourcePointeeType: Type;
      readonly explicitSourcePointeeTypeNode?: Node;
      readonly pointerExpression: Node;
      readonly pointerType: Type;
      readonly fromSourceExpression: Node;
      readonly fromSourceType: Type;
      readonly toSourceExpression: Node;
      readonly toSourceType: Type;
    }
  );

interface RawPointerOperationFactBase {
  readonly call: Node;
  readonly resultType: Type;
}

export type RawPointerOperationFact = RawPointerOperationFactBase &
  (
    | {
      readonly operation: "bind-raw-pointer";
      readonly identityExpression: Node;
      readonly identityType: Type;
    }
    | {
      readonly operation: "equal-raw-pointer";
      readonly leftExpression: Node;
      readonly leftType: Type;
      readonly rightExpression: Node;
      readonly rightType: Type;
    }
    | {
      readonly operation: "hash-raw-pointer";
      readonly pointerExpression: Node;
      readonly pointerType: Type;
    }
  );

export interface StructFact {
  readonly valueType: boolean;
  readonly fields?: readonly FieldFact[];
}

export interface FieldFact {
  readonly name: string;
  readonly type: Node;
  readonly readonly?: boolean;
}

export interface AttributeFact {
  readonly target: Node;
  readonly attributeName: string;
  readonly arguments?: readonly Node[];
}

export interface DefaultValueFact {
  readonly type: Node;
}

export interface FlowStateFact {
  readonly state: "moved" | "borrowed-shared" | "borrowed-mut";
}

export declare const argumentPassingFactKey: ExtensionFactKey<ArgumentPassingFact>;
export declare const functionPointerFactKey: ExtensionFactKey<FunctionPointerFact>;
export declare const pointerFactKey: ExtensionFactKey<PointerFact>;
export declare const rawPointerFactKey: ExtensionFactKey<RawPointerFact>;
export declare const pointerOperationFactKey: ExtensionFactKey<PointerOperationFact>;
export declare const rawPointerOperationFactKey: ExtensionFactKey<RawPointerOperationFact>;
export declare const structFactKey: ExtensionFactKey<StructFact>;
export declare const fieldFactKey: ExtensionFactKey<FieldFact>;
export declare const attributeFactKey: ExtensionFactKey<AttributeFact>;
export declare const defaultValueFactKey: ExtensionFactKey<DefaultValueFact>;
export declare const flowStateFactKey: ExtensionFactKey<FlowStateFact>;
