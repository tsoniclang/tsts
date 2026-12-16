package usage

import (
	"fmt"
	"go/ast"
	"go/constant"
	"go/token"
	"go/types"

	"golang.org/x/tools/go/packages"
)

func checkCacheHits(nodes, checker *packages.Package) error {
	for _, kind := range []string{"Node", "Symbol"} {
		key := declaration(nodes.Types.Scope(), kind)
		err := checkPointerMethod(nodes, kind+"IdGenerator", "Get"+kind+"Id", 1, 1, func(_ *types.Named, method *types.Signature, body []ast.Stmt) bool {
			return key != nil && types.Identical(method.Params().At(0).Type(), types.NewPointer(key)) &&
				assignedIDHit(nodes.TypesInfo, method.Params().At(0), member(key, "id"), body)
		})
		if err != nil {
			return err
		}
	}
	if err := checkMemberProjection(checker); err != nil {
		return err
	}
	return checkPointerMethod(checker, "StructuredType", "getPropertyAt", 1, 1, func(owner *types.Named, method *types.Signature, body []ast.Stmt) bool {
		return propertyHit(checker.TypesInfo, owner, method, body)
	})
}

func checkPointerMethod(pkg *packages.Package, receiver, method string, params, results int, accepts func(*types.Named, *types.Signature, []ast.Stmt) bool) error {
	owner := declaration(pkg.Types.Scope(), receiver)
	missing := fmt.Errorf("%s: missing pointer method %s.%s", pkg.PkgPath, receiver, method)
	if owner == nil {
		return missing
	}
	target, ok := member(owner, method).(*types.Func)
	if !ok {
		return missing
	}
	sig := target.Signature()
	pointer, indirect := sig.Recv().Type().(*types.Pointer)
	if !indirect {
		return missing
	}
	instance, named := pointer.Elem().(*types.Named)
	for _, file := range pkg.Syntax {
		for _, top := range file.Decls {
			fn, ok := top.(*ast.FuncDecl)
			if !ok || pkg.TypesInfo.Defs[fn.Name] != target {
				continue
			}
			if fn.Body == nil || sig.Params().Len() != params || sig.Results().Len() != results ||
				!named || instance.Origin() != owner || !accepts(owner, sig, fn.Body.List) {
				return fmt.Errorf("%s: changed source contract in %s.%s", pkg.Fset.Position(fn.Pos()), receiver, method)
			}
			return nil
		}
	}
	return missing
}

func localRead(info *types.Info, statement ast.Stmt) (types.Object, ast.Expr) {
	assign, ok := statement.(*ast.AssignStmt)
	if !ok || assign.Tok != token.DEFINE || len(assign.Lhs) != 1 || len(assign.Rhs) != 1 {
		return nil, nil
	}
	name, ok := assign.Lhs[0].(*ast.Ident)
	if !ok {
		return nil, nil
	}
	return info.Defs[name], assign.Rhs[0]
}

func missOperand(info *types.Info, statement ast.Stmt, nilMiss bool) ast.Expr {
	guard, ok := statement.(*ast.IfStmt)
	if !ok || guard.Init != nil || guard.Else != nil {
		return nil
	}
	compare, ok := ast.Unparen(guard.Cond).(*ast.BinaryExpr)
	if !ok || compare.Op != token.EQL {
		return nil
	}
	right := info.Types[compare.Y]
	if nilMiss {
		if !right.IsNil() {
			return nil
		}
	} else if right.Value == nil || right.Value.Kind() != constant.Int || constant.Sign(right.Value) != 0 {
		return nil
	}
	return compare.X
}

func hitResult(statement ast.Stmt) ast.Expr {
	if returned, ok := statement.(*ast.ReturnStmt); ok && len(returned.Results) == 1 {
		return returned.Results[0]
	}
	return nil
}

func hitSelector(info *types.Info, expr ast.Expr, base, field types.Object) bool {
	access, ok := expr.(*ast.SelectorExpr)
	return ok && field != nil && origin(info.Uses[access.Sel]) == field && refersTo(info, access.X, base)
}

func assignedIDHit(info *types.Info, key, field types.Object, body []ast.Stmt) bool {
	if len(body) != 3 || field == nil {
		return false
	}
	id, read := localRead(info, body[0])
	load, ok := read.(*ast.CallExpr)
	if !ok || id == nil || len(load.Args) != 0 {
		return false
	}
	atomic, ok := types.Unalias(field.Type()).(*types.Named)
	if !ok || atomic.Obj().Pkg() == nil || atomic.Obj().Pkg().Path() != "sync/atomic" || atomic.Obj().Name() != "Uint64" {
		return false
	}
	method, ok := load.Fun.(*ast.SelectorExpr)
	if !ok || info.Uses[method.Sel] != member(atomic, "Load") || !hitSelector(info, method.X, key, field) {
		return false
	}
	if !localMiss(info, body[1], id, false) {
		return false
	}
	result, ok := hitResult(body[2]).(*ast.CallExpr)
	return ok && info.Types[result.Fun].IsType() && len(result.Args) == 1 &&
		types.Identical(info.TypeOf(result).Underlying(), types.Typ[types.Uint64]) && refersTo(info, result.Args[0], id)
}

func localMiss(info *types.Info, statement ast.Stmt, local types.Object, nilMiss bool) bool {
	return local != nil && refersTo(info, missOperand(info, statement, nilMiss), local)
}

func propertyHit(info *types.Info, owner *types.Named, method *types.Signature, body []ast.Stmt) bool {
	if len(body) != 6 {
		return false
	}
	receiver := method.Recv()
	lazy, state := localRead(info, body[0])
	read, ok := state.(*ast.CallExpr)
	if !ok || len(read.Args) != 0 || !hitSelector(info, read.Fun, receiver, member(owner, "getLazyState")) ||
		!localMiss(info, body[1], lazy, true) {
		return false
	}
	properties := member(owner, "properties")
	if !hitSelector(info, missOperand(info, body[2], true), receiver, properties) {
		return false
	}
	entry, lookup := localRead(info, body[3])
	slot, ok := lookup.(*ast.IndexExpr)
	return ok && hitSelector(info, slot.X, receiver, properties) &&
		refersTo(info, slot.Index, method.Params().At(0)) && localMiss(info, body[4], entry, true) &&
		refersTo(info, hitResult(body[5]), entry)
}
