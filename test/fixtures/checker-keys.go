package checker

import (
	"fmt"

	"github.com/microsoft/TypeScript/tsc/internal/ast"
)

func PrintCheckerKeys() {
	emit := func(key CacheHashKey, constrained bool) {
		fmt.Printf("%016x%016x %t\n", key.Hi, key.Lo, constrained)
	}
	values := make([]*Type, 257)
	for index := range values {
		values[index] = &Type{id: TypeId(0xffffffff - index)}
	}
	symbol := ast.NewSymbol()
	var generator ast.SymbolIdGenerator
	generator.GetSymbolId(symbol)
	alias := &TypeAlias{symbol: symbol, typeArguments: values[1:49]}
	for _, length := range []int{0, 1, 2, 3, 4, 45, 46, 47, 48, 57, 58, 59, 257} {
		types := values[:length]
		emit(getTypeListKey(types), false)
		for _, selected := range []*TypeAlias{nil, alias} {
			for _, flag := range []bool{false, true} {
				emit(getTypeInstantiationKey(types, selected, flag), false)
				emit(getConditionalTypeKey(types, selected, flag), false)
			}
			emit(getIndexedAccessKey(values[1], values[0], 0x80000004, selected), false)
		}
	}
	for _, identity := range []bool{false, true} {
		emit(getRelationKey(values[0], values[1], 0x80000002, identity, false))
		emit(getRelationKey(values[1], values[0], 0x80000002, identity, false))
	}

	checker := &Checker{}
	parameter := checker.newTypeParameter(nil)
	parameter.AsTypeParameter().constraint = values[0]
	parameter.AsConstrainedType().resolvedBaseConstraint = values[0]
	reference := func(target *Type) *Type {
		result := checker.newObjectType(ObjectFlagsReference, nil)
		result.AsObjectType().target = target
		result.AsTypeReference().resolvedTypeArguments = []*Type{parameter, parameter}
		return result
	}
	first, second := reference(values[1]), reference(values[2])
	const both = IntersectionStateSource | IntersectionStateTarget
	for _, ignore := range []bool{false, true} {
		emit(getRelationKey(first, second, both, false, ignore))
		emit(getRelationKey(second, first, both, true, ignore))
		emit(getRelationKey(first, values[0], IntersectionStateSource, false, ignore))
	}
}
