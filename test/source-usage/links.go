package usage

import (
	"go/ast"
	"go/constant"
	"go/token"
	"go/types"

	"golang.org/x/tools/go/packages"
)

func checkLinkOperations(core *packages.Package) error {
	info := core.TypesInfo
	err := checkPointerMethod(core, "LinkStore", "TryGet", 1, 1, func(owner *types.Named, method *types.Signature, body []ast.Stmt) bool {
		if len(body) != 1 {
			return false
		}
		slot, ok := hitResult(body[0]).(*ast.IndexExpr)
		return ok && hitSelector(info, slot.X, method.Recv(), member(owner, "entries")) && refersTo(info, slot.Index, method.Params().At(0))
	})
	if err != nil {
		return err
	}
	for _, method := range []string{"Get", "TryGet"} {
		err := checkPointerMethod(core, "PagedLinkStore", method, 1, 1, func(owner *types.Named, sig *types.Signature, body []ast.Stmt) bool {
			if len(body) < 3 || !types.Identical(sig.Params().At(0).Type(), types.Typ[types.Uint64]) {
				return false
			}
			index, shift := localRead(info, body[0])
			pages := pageAccess{info, core.Types.Scope(), sig.Recv(), sig.Params().At(0), index, member(owner, "pages"), member(owner, "arena")}
			if index == nil || !pages.keyPart(shift, token.SHR, "LinkPageShift") {
				return false
			}
			if method == "TryGet" {
				return pages.lookup(body)
			}
			return pages.allocate(body)
		})
		if err != nil {
			return err
		}
	}
	return nil
}

type pageAccess struct {
	info                             *types.Info
	scope                            *types.Scope
	store, key, number, pages, arena types.Object
}

func (access pageAccess) keyPart(expr ast.Expr, operation token.Token, name string) bool {
	binary, ok := expr.(*ast.BinaryExpr)
	return ok && binary.Op == operation && refersTo(access.info, binary.X, access.key) && refersTo(access.info, binary.Y, access.scope.Lookup(name))
}

func (access pageAccess) table(expr ast.Expr) bool {
	return hitSelector(access.info, expr, access.store, access.pages)
}

func (access pageAccess) page(expr ast.Expr) bool {
	selection, ok := expr.(*ast.IndexExpr)
	return ok && access.table(selection.X) && refersTo(access.info, selection.Index, access.number)
}

func (access pageAccess) slot(expr ast.Expr, page types.Object) bool {
	selection, ok := expr.(*ast.IndexExpr)
	return ok && refersTo(access.info, selection.X, page) && access.keyPart(selection.Index, token.AND, "LinkPageMask")
}

func (access pageAccess) bounds(expr ast.Expr, operator token.Token) bool {
	compare, ok := expr.(*ast.BinaryExpr)
	if !ok || compare.Op != operator {
		return false
	}
	index, cast := compare.X.(*ast.CallExpr)
	length, call := compare.Y.(*ast.CallExpr)
	return cast && refersTo(access.info, index.Fun, types.Universe.Lookup("int")) && len(index.Args) == 1 && refersTo(access.info, index.Args[0], access.number) &&
		call && refersTo(access.info, length.Fun, types.Universe.Lookup("len")) && len(length.Args) == 1 && access.table(length.Args[0])
}

func (access pageAccess) lookup(body []ast.Stmt) bool {
	outer, ok := body[1].(*ast.IfStmt)
	if len(body) != 3 || !access.info.Types[hitResult(body[2])].IsNil() || !ok || outer.Init != nil || outer.Else != nil ||
		!access.bounds(outer.Cond, token.LSS) || len(outer.Body.List) != 1 {
		return false
	}
	inner, ok := outer.Body.List[0].(*ast.IfStmt)
	if !ok || inner.Else != nil || len(inner.Body.List) != 1 {
		return false
	}
	page, read := localRead(access.info, inner.Init)
	guard, ok := inner.Cond.(*ast.BinaryExpr)
	return page != nil && access.page(read) && ok && guard.Op == token.NEQ && refersTo(access.info, guard.X, page) &&
		access.info.Types[guard.Y].IsNil() && access.slot(hitResult(inner.Body.List[0]), page)
}

func assigned(statement ast.Stmt) (ast.Expr, ast.Expr) {
	write, ok := statement.(*ast.AssignStmt)
	if !ok || write.Tok != token.ASSIGN || len(write.Lhs) != 1 || len(write.Rhs) != 1 {
		return nil, nil
	}
	return write.Lhs[0], write.Rhs[0]
}

func plusOne(info *types.Info, expr ast.Expr) ast.Expr {
	add, ok := expr.(*ast.BinaryExpr)
	if ok && add.Op == token.ADD {
		value := info.Types[add.Y].Value
		if value != nil && value.Kind() == constant.Int && constant.Compare(value, token.EQL, constant.MakeInt64(1)) {
			return add.X
		}
	}
	return nil
}

func (access pageAccess) growth(stmt ast.Stmt) bool {
	branch, ok := stmt.(*ast.IfStmt)
	if !ok || branch.Init != nil || branch.Else != nil || !access.bounds(branch.Cond, token.GEQ) || len(branch.Body.List) != 1 {
		return false
	}
	target, expr := assigned(branch.Body.List[0])
	view, ok := expr.(*ast.SliceExpr)
	if !access.table(target) || !ok || view.Low != nil || view.Slice3 || !refersTo(access.info, plusOne(access.info, view.High), access.number) {
		return false
	}
	grow, ok := view.X.(*ast.CallExpr)
	if !ok || len(grow.Args) != 2 || !access.table(grow.Args[0]) || !access.bounds(plusOne(access.info, grow.Args[1]), token.SUB) {
		return false
	}
	selector, ok := grow.Fun.(*ast.SelectorExpr)
	if !ok {
		return false
	}
	fn, ok := access.info.Uses[selector.Sel].(*types.Func)
	return ok && fn.Pkg() != nil && fn.Pkg().Path() == "slices" && fn.Name() == "Grow"
}

func (access pageAccess) publication(stmt ast.Stmt, value types.Object) (ast.Expr, *ast.CallExpr) {
	branch, ok := stmt.(*ast.IfStmt)
	if !ok || !localMiss(access.info, branch, value, true) || len(branch.Body.List) != 2 {
		return nil, nil
	}
	local, source := assigned(branch.Body.List[0])
	address, stored := assigned(branch.Body.List[1])
	if !refersTo(access.info, local, value) || !refersTo(access.info, stored, value) {
		return nil, nil
	}
	create, _ := source.(*ast.CallExpr)
	return address, create
}

func (access pageAccess) allocate(body []ast.Stmt) bool {
	if len(body) != 7 || !access.growth(body[1]) {
		return false
	}
	page, read := localRead(access.info, body[2])
	address, create := access.publication(body[3], page)
	if !access.page(read) || !access.page(address) || create == nil || !refersTo(access.info, create.Fun, types.Universe.Lookup("new")) ||
		len(create.Args) != 1 || !access.info.Types[create.Args[0]].IsType() || !types.Identical(access.info.TypeOf(create), page.Type()) {
		return false
	}
	link, selectLink := localRead(access.info, body[4])
	slot, allocate := access.publication(body[5], link)
	arena := declaration(access.scope, "Arena")
	if arena == nil || !access.slot(selectLink, page) || !access.slot(slot, page) || allocate == nil || len(allocate.Args) != 0 {
		return false
	}
	call, ok := allocate.Fun.(*ast.SelectorExpr)
	return ok && origin(access.info.Uses[call.Sel]) == member(arena, "New") && hitSelector(access.info, call.X, access.store, access.arena) &&
		refersTo(access.info, hitResult(body[6]), link)
}
