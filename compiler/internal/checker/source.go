package checker

import "github.com/microsoft/TypeScript/tsc/internal/ast"

type SourceLanguage struct {
	Intrinsic func(declaration *ast.Node, symbol *ast.Symbol, create func(codeUnit bool) *Type) *Type
	Literal   func(node *ast.Node, contextual *Type) *Type
	Unary     func(node *ast.Node, operand *Type, contextual *Type, reject func() *Type) *Type
	Binary    func(left *ast.Node, leftType *Type, operator *ast.Node, right *ast.Node, rightType *Type, boolean *Type, reject func() *Type) *Type
}

func (t *Type) IsSourceScalar() bool {
	return t.kind == typeKindNativeNumber || t.kind == typeKindCodeUnit
}

func (t *Type) isPrimitive() bool {
	return t.flags&TypeFlagsPrimitive != 0 || t.IsSourceScalar()
}

func (t *Type) hasCategory(mask TypeFlags) bool {
	return t.flags&mask != 0 || mask&TypeFlagsPrimitive == TypeFlagsPrimitive && t.IsSourceScalar()
}

func (c *Checker) newSourceScalar(symbol *ast.Symbol, codeUnit bool) *Type {
	kind := typeKindNativeNumber
	if codeUnit {
		kind = typeKindCodeUnit
	}
	return c.newType(TypeFlagsNone, ObjectFlagsNone, &Type{symbol: symbol}, kind)
}
