import type { Location } from "@tsonic/typescript-runtime";
import { toHostString } from "@gotots/gostdlib/internal/portable/utf8/codec.js";
import { Node, SourceFile } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/ast.js";
import { Symbol as CompilerSymbol } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/symbol.js";
import { GetSourceFileOfNode } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/utilities.js";
import { Type, TypeFlagsBigIntLike, TypeFlagsBooleanLike, TypeFlagsNull,
  TypeFlagsNumberLike, TypeFlagsStringLike, TypeFlagsUndefined } from "../modules/github.com/microsoft/!type!script/tsc/internal/checker/types.js";
import type { IntegerDomain, NumericDomain, SourceDomain } from "../sdk/tsonic-api.js";

export type NodeRef = Location<Node>;
export type TypeRef = Location<Type>;
export type SymbolRef = Location<CompilerSymbol>;
export type FileRef = Location<SourceFile>;

const widths: Record<Exclude<IntegerDomain, "nativeInt" | "nativeUint">, number> = {
  int8: 8, uint8: 8, int16: 16, uint16: 16, int32: 32, uint32: 32,
  int64: 64, uint64: 64, int128: 128, uint128: 128,
};

export function isFixed(domain: SourceDomain): domain is IntegerDomain {
  return Object.hasOwn(widths, domain) || domain === "nativeInt" || domain === "nativeUint";
}

export function width(domain: IntegerDomain, nativeWidth: 32 | 64 | undefined): number | undefined {
  return domain === "nativeInt" || domain === "nativeUint" ? nativeWidth : widths[domain];
}

export function signed(domain: IntegerDomain): boolean {
  return domain !== "nativeUint" && !domain.startsWith("u");
}

export function numeric(domain: SourceDomain | undefined): domain is NumericDomain {
  return domain !== undefined && domain !== "string" && domain !== "char"
    && domain !== "absence" && domain !== "boolean";
}

const nativeNumbers: readonly Exclude<NumericDomain, "float64" | "bigint">[] = [
  "int8", "uint8", "int16", "uint16", "int32", "uint32", "int64", "uint64",
  "int128", "uint128", "nativeInt", "nativeUint", "float16", "float32", "decimal",
];

function declarations() {
  const types = nativeNumbers.map(name => `export type ${name} = intrinsic;`);
  types.push("export type float64 = number;", "export type char = intrinsic;");
  const numbers = ["float64", ...nativeNumbers];
  types.push(`type NumericInput = number | bigint | ${nativeNumbers.join(" | ")};`);
  for (const name of numbers) types.push(`export declare function ${name}(value: NumericInput): ${name};`);
  return types.join("\n") + "\n";
}

export const scalarDocument = Object.freeze({
  specifier: "@tsonic/types",
  path: "tsts-language://types/index.d.ts",
  text: declarations(),
});

export function scalarRegistry(owns: (file: FileRef) => boolean) {
  const domains = new Map<string, SourceDomain>();
  const primitive = new WeakMap<Type, SourceDomain>();
  for (const name of nativeNumbers) domains.set(name, name);
  domains.set("char", "char");
  domains.set("float64", "float64");

  function binding(declaration: NodeRef) {
    const file = GetSourceFileOfNode(declaration);
    if (!file || !owns(file)) return undefined;
    const name = Node.Name(declaration);
    return name && domains.get(toHostString(Node.Text(name)));
  }

  function domain(type: TypeRef | undefined): SourceDomain | undefined {
    if (!type) return undefined;
    const flags = Type.Flags(type);
    if (Type.IsSourceScalar(type)) {
      const value = primitive.get(type.value);
      if (!value) throw new Error("Unknown language primitive");
      return value;
    }
    if (flags & TypeFlagsNumberLike) return "float64";
    if (flags & TypeFlagsBigIntLike) return "bigint";
    if (flags & TypeFlagsBooleanLike) return "boolean";
    if (flags & TypeFlagsStringLike) return "string";
    if (flags & (TypeFlagsNull | TypeFlagsUndefined)) return "absence";
    return undefined;
  }

  function intrinsic(declaration: NodeRef, symbol: SymbolRef, create: (codeUnit: boolean) => TypeRef | undefined) {
    const name = binding(declaration);
    if (!name) return undefined;
    const members = CompilerSymbol.Declarations(symbol);
    if (toHostString(CompilerSymbol.Name(symbol)) !== name || !members.length) return undefined;
    let exact = false;
    for (let index = 0; index < members.length; index++) {
      const member = members.get(index);
      if (!member || binding(member) !== name) return undefined;
      if (member.value === declaration.value) exact = true;
    }
    if (!exact) return undefined;
    const result = create(name === "char");
    if (!result) throw new Error("Compiler failed to construct a native type");
    primitive.set(result.value, name);
    return result;
  }

  return { binding, domain, intrinsic };
}

export type ScalarRegistry = ReturnType<typeof scalarRegistry>;
