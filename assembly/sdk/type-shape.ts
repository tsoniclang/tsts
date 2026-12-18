import type { Location } from "@tsonic/typescript-runtime";
import { toHostString } from "@gotots/gostdlib/internal/portable/utf8/codec.js";
import { $goInterfaceAdapter$Named_jsnum$Number as NumericConstant } from "../support/interface-adapters/packages/jsnum.js";
import { $goInterfaceAdapter$string as StringConstant } from "../support/interface-adapters/language/scalars.js";
import { Symbol as CompilerSymbol } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/symbol.js";
import { CheckFlagsOptionalParameter, CheckFlagsRestParameter } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/checkflags.js";
import { SymbolFlagsOptional } from "../modules/github.com/microsoft/!type!script/tsc/internal/ast/symbolflags.js";
import { Checker, getBigIntLiteralValue, getNumberLiteralValue } from "../modules/github.com/microsoft/!type!script/tsc/internal/checker/checker.js";
import {
  IndexInfo, Signature, SignatureKindCall, SignatureKindConstruct,
  SubstitutionType, TupleType, Type,
} from "../modules/github.com/microsoft/!type!script/tsc/internal/checker/types.js";
import * as flags from "../modules/github.com/microsoft/!type!script/tsc/internal/checker/types.js";
import { PseudoBigInt } from "../modules/github.com/microsoft/!type!script/tsc/internal/jsnum/pseudobigint.js";
import { collect, type scope } from "./references.js";
import type { syntaxReader, NodeRef } from "./syntax.js";
import type {
  Signature as PublicSignature, Symbol, Type as PublicType, TypeShapeQueries, TypeTupleElementInfo,
} from "./api.js";

export interface CheckerScope {
  readonly typeAt: (node: NodeRef) => Location<Type> | undefined;
  readonly expressionSymbols: (node: NodeRef) => {
    readonly source: Location<CompilerSymbol> | undefined;
    readonly selected: Location<CompilerSymbol> | undefined;
  };
  readonly nodes: ReturnType<typeof syntaxReader>["nodes"];
  readonly symbols: ReturnType<typeof scope<Location<CompilerSymbol>, Symbol>>;
  readonly types: ReturnType<typeof scope<Location<Type>, PublicType>>;
  readonly signatures: ReturnType<typeof scope<Location<Signature>, PublicSignature>>;
}

export function primaryDeclaration(symbol: Location<CompilerSymbol>) {
  const value = CompilerSymbol.ValueDeclaration(symbol);
  if (value) return value;
  const declarations = CompilerSymbol.Declarations(symbol);
  return declarations.length ? declarations.get(0) : undefined;
}

function elementKind(value: number) {
  switch (value) {
    case flags.ElementFlagsRequired: return "required";
    case flags.ElementFlagsOptional: return "optional";
    case flags.ElementFlagsRest: return "rest";
    case flags.ElementFlagsVariadic: return "variadic";
    default: throw new Error("Invalid selected tuple element kind");
  }
}

export function shapeQueries(checker: { value: Checker }, owners: CheckerScope): TypeShapeQueries {
  const { nodes, symbols, types, signatures } = owners;
  function has(mask: number) {
    return (input: PublicType | undefined) => !!input && (Type.Flags(types.require(input)) & mask) !== 0;
  }
  function typeReference(input: PublicType | undefined) {
    if (!input) return false;
    const type = types.require(input);
    return (Type.Flags(type) & flags.TypeFlagsObject) !== 0
      && (Type.ObjectFlags(type) & flags.ObjectFlagsReference) !== 0;
  }
  function tuple(input: PublicType | undefined) {
    return !!input && Type.IsTupleType(types.require(input));
  }
  function typeArguments(input: PublicType | undefined) {
    return input && typeReference(input) ? collect(Checker.GetTypeArguments(checker, types.require(input))).map(types.publish) : [];
  }
  function tupleMembers(type: Location<Type>): readonly TypeTupleElementInfo[] {
    if (!Type.IsTupleType(type)) return [];
    const target = Type.TargetTupleType(type);
    const elements = TupleType.ElementInfos(target);
    const kinds = TupleType.ElementFlags(target);
    const args = collect(Checker.GetTypeArguments(checker, type));
    if (args.length !== kinds.length) throw new Error("Tuple type and element count differ");
    return Object.freeze(args.map((item, index) => {
      const declaration = index < elements.length ? elements.get(index).labeledDeclaration : undefined;
      return Object.freeze({
        type: types.publish(item), elementKind: elementKind(kinds.get(index)),
        ...(declaration && { declaration: nodes.publish(declaration) }),
      });
    }));
  }
  function signatureList(kind: number) {
    return (input: PublicType | undefined) => input
      ? collect(Checker.GetSignaturesOfType(checker, types.require(input), kind)).map(signatures.publish)
      : [];
  }
  function mapType(operation: (owner: { value: Checker }, value: Location<Type>) => Location<Type> | undefined) {
    return (input: PublicType | undefined) => {
      const type = input && operation(checker, types.require(input));
      return type && types.publish(type);
    };
  }
  const api: TypeShapeQueries = {
    getConstantValue(input) {
      if (!input) return undefined;
      const value = Checker.GetConstantValue(checker, nodes.require(input));
      if (value instanceof NumericConstant) return value.$go$value.$value;
      if (StringConstant.$is(value)) return toHostString(value.$go$value);
      return undefined;
    },
    getReturnTypeOfSignature(input) {
      const type = input && Checker.GetReturnTypeOfSignature(checker, signatures.require(input));
      return type && types.publish(type);
    },
    couldContainTypeVariables(input) {
      if (!input) return false;
      const query = checker.value.couldContainTypeVariables;
      if (!query) throw new Error("Compiler type variable query is unavailable");
      return query(types.require(input));
    },
    getNumericLiteralTypeValue(input) {
      if (!input) return undefined;
      const type = types.require(input);
      if (Type.IsNumberLiteral(type)) return getNumberLiteralValue(type).$value;
      if (Type.IsBigIntLiteral(type)) return BigInt(toHostString(PseudoBigInt.String(getBigIntLiteralValue(type))));
      return undefined;
    },
    isAny: has(flags.TypeFlagsAny),
    isUnknown: has(flags.TypeFlagsUnknown),
    isNever: has(flags.TypeFlagsNever),
    isVoidLike: has(flags.TypeFlagsVoidLike),
    isNullish: has(flags.TypeFlagsNullable),
    isStringLike: has(flags.TypeFlagsStringLike),
    isNumberLike: has(flags.TypeFlagsNumberLike),
    isBooleanLike: has(flags.TypeFlagsBooleanLike),
    isBigIntLike: has(flags.TypeFlagsBigIntLike),
    isSymbolLike: has(flags.TypeFlagsESSymbolLike),
    isUnion: has(flags.TypeFlagsUnion),
    isIntersection: has(flags.TypeFlagsIntersection),
    isTypeReference: typeReference,
    isTuple: tuple,
    isArrayLike: input => !!input && Checker.IsArrayLikeType(checker, types.require(input)),
    isTypeIdenticalTo: (left, right) => !!left && !!right && Checker.isTypeIdenticalTo(checker,
      types.require(left), types.require(right)),
    getUnionOrIntersectionTypes(input) {
      if (!input) return [];
      const type = types.require(input);
      return (Type.Flags(type) & flags.TypeFlagsUnionOrIntersection) !== 0
        ? collect(Type.Types(type)).map(types.publish) : [];
    },
    getTypeReferenceTarget(input) {
      if (!input || !typeReference(input)) return undefined;
      const target = Type.Target(types.require(input));
      return target && types.publish(target);
    },
    getTypeArguments: typeArguments,
    getSubstitutionBaseType(input) {
      if (!input) return undefined;
      const type = types.require(input);
      if (!(Type.Flags(type) & flags.TypeFlagsSubstitution)) return undefined;
      const base = SubstitutionType.BaseType(Type.AsSubstitutionType(type));
      return base && types.publish(base);
    },
    getTupleElementTypes: input => tuple(input) ? typeArguments(input) : [],
    getTupleElementInfos: input => input ? tupleMembers(types.require(input)) : [],
    getPropertyInfos(input) {
      if (!input) return [];
      return collect(Checker.GetPropertiesOfType(checker, types.require(input))).map(symbol => {
        const type = Checker.GetTypeOfSymbol(checker, symbol);
        if (!type) throw new Error("Missing selected property type");
        return Object.freeze({
          symbol: symbols.publish(symbol),
          rootSymbols: Object.freeze(collect(Checker.GetRootSymbols(checker, symbol)).map(symbols.publish)),
          name: toHostString(CompilerSymbol.Name(symbol)),
          type: types.publish(type),
          optional: (CompilerSymbol.Flags(symbol) & SymbolFlagsOptional) !== 0,
          readonly: Checker.IsReadonlySymbol(checker, symbol),
        });
      });
    },
    getCallSignatures: signatureList(SignatureKindCall),
    getConstructSignatures: signatureList(SignatureKindConstruct),
    getSignatureParameterInfos(input) {
      if (!input) return [];
      const signature = signatures.require(input);
      const original = Signature.Parameters(signature);
      const expanded = Checker.GetExpandedParameters(checker, signature, true);
      if (expanded.length !== 1) throw new Error("Expected one non-distributed signature");
      const parameters = collect(expanded.get(0));
      const restIndex = Signature.HasRestParameter(signature) ? original.length - 1 : -1;
      const rest = restIndex < 0 ? undefined : original.get(restIndex);
      const tail = rest && Checker.GetTypeOfSymbol(checker, rest);
      const members = tail ? tupleMembers(tail) : [];
      const split = members.length > 0 && parameters.length === restIndex + members.length;
      return parameters.map((parameter, index) => {
        const element = split && index >= restIndex ? members[index - restIndex] : undefined;
        const restSlot = !split && index === restIndex;
        const source = element || restSlot ? rest : parameter;
        const type = restSlot ? tail : Checker.GetTypeOfSymbol(checker, parameter);
        if (!source || !type) throw new Error("Missing selected parameter type or declaration");
        const declared = primaryDeclaration(source);
        const declaration = element?.declaration ?? (declared && nodes.publish(declared));
        const bits = CompilerSymbol.CheckFlags(parameter);
        const optional = element?.elementKind === "optional" || !!(bits & CheckFlagsOptionalParameter)
          || !!declaration && Checker.IsOptionalParameter(checker, nodes.require(declaration));
        const variable = restSlot || element?.elementKind === "rest" || element?.elementKind === "variadic"
          || !!(bits & CheckFlagsRestParameter);
        return Object.freeze({
          sourceSymbol: symbols.publish(source), type: types.publish(type),
          parameterKind: optional ? "optional" : variable ? "rest" : "required", ...(declaration && { declaration }),
        });
      });
    },
    getSignatureThisParameterInfo(input) {
      const symbol = input && Signature.ThisParameter(signatures.require(input));
      if (!symbol) return undefined;
      const type = Checker.GetTypeOfSymbol(checker, symbol);
      if (!type) throw new Error("Missing signature receiver type");
      const declaration = primaryDeclaration(symbol);
      return Object.freeze({
        symbol: symbols.publish(symbol), type: types.publish(type),
        ...(declaration && { declaration: nodes.publish(declaration) }),
      });
    },
    getIndexInfos(input) {
      if (!input) return [];
      return collect(Checker.GetIndexInfosOfType(checker, types.require(input))).map(info => {
        const key = IndexInfo.KeyType(info);
        const value = IndexInfo.ValueType(info);
        const declaration = IndexInfo.Declaration(info);
        const symbol = info.value.indexSymbol;
        return Object.freeze({
          keyType: key && types.publish(key), valueType: value && types.publish(value),
          readonly: IndexInfo.IsReadonly(info), declaration: declaration && nodes.publish(declaration),
          symbol: symbol && symbols.publish(symbol), components: collect(info.value.components).map(nodes.publish),
        });
      });
    },
    getApparentType: mapType(Checker.GetApparentType),
    getWidenedType: mapType(Checker.GetWidenedType),
    removeMissingOrUndefined: mapType(Checker.RemoveMissingOrUndefinedType),
  };
  return Object.freeze(api);
}
