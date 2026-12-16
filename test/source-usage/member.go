package usage

import (
	"fmt"
	"go/ast"
	"go/token"
	"go/types"

	"golang.org/x/tools/go/packages"
)

func checkMemberProjection(checker *packages.Package) error {
	scope, info := checker.Types.Scope(), checker.TypesInfo
	structured := declaration(scope, "StructuredType")
	reference := declaration(scope, "TypeReference")
	if structured == nil || reference == nil {
		return fmt.Errorf("%s: missing member layout", checker.PkgPath)
	}
	for _, source := range []struct {
		owner, name string
		path        []string
	}{
		{"TypeBase", "AsType", []string{"ConstrainedType", "TypeBase"}},
		{"Type", "objectFlags", []string{"ConstrainedType", "TypeBase", "Type"}},
	} {
		selected, ok := types.LookupSelection(types.NewPointer(structured), false, checker.Types, source.name)
		owner := declaration(scope, source.owner)
		if !ok || owner == nil || selected.Obj() != member(owner, source.name) || !viaHeader(structured, selected.Index(), source.path) {
			return fmt.Errorf("%s: expected StructuredType to select %s.%s", checker.PkgPath, source.owner, source.name)
		}
	}
	err := checkPointerMethod(checker, "TypeBase", "AsType", 0, 1, func(owner *types.Named, sig *types.Signature, body []ast.Stmt) bool {
		if len(body) != 1 {
			return false
		}
		address, ok := hitResult(body[0]).(*ast.UnaryExpr)
		return ok && address.Op == token.AND && hitSelector(info, address.X, sig.Recv(), member(owner, "Type"))
	})
	if err != nil {
		return err
	}
	return checkPointerMethod(checker, "Type", "AsTypeReference", 0, 1, func(owner *types.Named, sig *types.Signature, body []ast.Stmt) bool {
		if len(body) != 2 || !info.Types[hitResult(body[1])].IsNil() {
			return false
		}
		branch, ok := body[0].(*ast.IfStmt)
		if !ok || branch.Init != nil || branch.Else != nil || len(branch.Body.List) != 1 {
			return false
		}
		bound := func(expr ast.Expr, op token.Token, name string) bool {
			compare, ok := expr.(*ast.BinaryExpr)
			return ok && compare.Op == op && hitSelector(info, compare.X, sig.Recv(), member(owner, "kind")) &&
				refersTo(info, compare.Y, scope.Lookup(name))
		}
		both, ok := branch.Cond.(*ast.BinaryExpr)
		if !ok || both.Op != token.LAND || !bound(both.X, token.GEQ, "typeKindTypeReference") || !bound(both.Y, token.LEQ, "typeKindTuple") {
			return false
		}
		target := types.NewPointer(reference)
		pointer := conversionOperand(info, hitResult(branch.Body.List[0]), target)
		return refersTo(info, conversionOperand(info, pointer, types.Typ[types.UnsafePointer]), sig.Recv())
	})
}

func viaHeader(owner *types.Named, indices []int, path []string) bool {
	if len(indices) != len(path)+1 {
		return false
	}
	for depth, name := range path {
		record, ok := owner.Underlying().(*types.Struct)
		if !ok || indices[depth] != 0 {
			return false
		}
		field := record.Field(0)
		child, ok := field.Type().(*types.Named)
		if !ok || !field.Embedded() || field.Name() != name {
			return false
		}
		owner = child
	}
	return true
}

func conversionOperand(info *types.Info, expr ast.Expr, target types.Type) ast.Expr {
	call, ok := expr.(*ast.CallExpr)
	if !ok || !info.Types[call.Fun].IsType() || len(call.Args) != 1 || !types.Identical(info.TypeOf(call), target) {
		return nil
	}
	return call.Args[0]
}
