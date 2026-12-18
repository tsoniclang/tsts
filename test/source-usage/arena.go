package usage

import (
	"fmt"
	"go/ast"
	"go/constant"
	"go/token"
	"go/types"

	"golang.org/x/tools/go/packages"
	"golang.org/x/tools/go/types/typeutil"
)

func checkDeclarationSlices(core *packages.Package) error {
	info := core.TypesInfo
	err := checkPointerMethod(core, "Arena", "NewSlice1", 1, 1, func(owner *types.Named, sig *types.Signature, body []ast.Stmt) bool {
		if len(body) != 3 {
			return false
		}
		result, expr := localRead(info, body[0])
		call, ok := expr.(*ast.CallExpr)
		if !ok || result == nil || !hitSelector(info, call.Fun, sig.Recv(), member(owner, "NewSlice")) ||
			len(call.Args) != 1 || !integerValue(info, call.Args[0], 1) {
			return false
		}
		dest, value := assigned(body[1])
		slot, ok := dest.(*ast.IndexExpr)
		return ok && refersTo(info, slot.X, result) && zeroInteger(info, slot.Index) &&
			refersTo(info, value, sig.Params().At(0)) && refersTo(info, hitResult(body[2]), result)
	})
	if err != nil {
		return err
	}
	if err := checkArenaSizing(core); err != nil {
		return err
	}
	return checkPointerMethod(core, "Arena", "NewSlice", 1, 1, func(owner *types.Named, sig *types.Signature, body []ast.Stmt) bool {
		window := arenaWindow{core, sig.Recv(), member(owner, "data"), sig.Params().At(0)}
		return window.fresh(body)
	})
}

type arenaWindow struct {
	core              *packages.Package
	owner, data, size types.Object
}

func (window arenaWindow) measure(expr ast.Expr, builtin string) bool {
	info := window.core.TypesInfo
	call, ok := expr.(*ast.CallExpr)
	return ok && typeutil.Callee(info, call) == types.Universe.Lookup(builtin) &&
		len(call.Args) == 1 && hitSelector(info, call.Args[0], window.owner, window.data)
}

func (window arenaWindow) end(expr ast.Expr) bool {
	sum, ok := expr.(*ast.BinaryExpr)
	return ok && sum.Op == token.ADD && window.measure(sum.X, "len") && refersTo(window.core.TypesInfo, sum.Y, window.size)
}

func (window arenaWindow) fresh(body []ast.Stmt) bool {
	info := window.core.TypesInfo
	if len(body) != 6 {
		return false
	}
	zero, ok := body[0].(*ast.IfStmt)
	if !ok || !localMiss(info, zero, window.size, false) {
		return false
	}
	empty := zero.Body.List
	if len(empty) != 1 || !info.Types[hitResult(empty[0])].IsNil() || !window.growth(body[1]) {
		return false
	}
	end, sum := localRead(info, body[2])
	result, borrow := localRead(info, body[3])
	view, ok := borrow.(*ast.SliceExpr)
	if end == nil || result == nil || !window.end(sum) || !ok || !view.Slice3 ||
		!hitSelector(info, view.X, window.owner, window.data) || !window.measure(view.Low, "len") ||
		!refersTo(info, view.High, end) || !refersTo(info, view.Max, end) {
		return false
	}
	target, advance := assigned(body[4])
	reslice, ok := advance.(*ast.SliceExpr)
	return ok && reslice.Low == nil && !reslice.Slice3 && refersTo(info, reslice.High, end) &&
		hitSelector(info, target, window.owner, window.data) && hitSelector(info, reslice.X, window.owner, window.data) &&
		refersTo(info, hitResult(body[5]), result)
}

func (window arenaWindow) growth(stmt ast.Stmt) bool {
	info := window.core.TypesInfo
	branch, ok := stmt.(*ast.IfStmt)
	if !ok || branch.Init != nil || branch.Else != nil || len(branch.Body.List) != 3 {
		return false
	}
	test, ok := branch.Cond.(*ast.BinaryExpr)
	if !ok || test.Op != token.GTR || !window.end(test.X) || !window.measure(test.Y, "cap") {
		return false
	}
	body := branch.Body.List
	next, expr := localRead(info, body[0])
	calc, ok := expr.(*ast.CallExpr)
	sizeFn, declared := window.core.Types.Scope().Lookup("nextArenaSize").(*types.Func)
	if !declared || next == nil || !ok || len(calc.Args) != 1 || !window.measure(calc.Args[0], "cap") ||
		origin(typeutil.Callee(info, calc)) != sizeFn {
		return false
	}
	standalone, ok := body[1].(*ast.IfStmt)
	if !ok || standalone.Init != nil || standalone.Else != nil || len(standalone.Body.List) != 1 {
		return false
	}
	compare, ok := standalone.Cond.(*ast.BinaryExpr)
	if !ok || compare.Op != token.GTR || !refersTo(info, compare.X, window.size) || !refersTo(info, compare.Y, next) {
		return false
	}
	create, ok := hitResult(standalone.Body.List[0]).(*ast.CallExpr)
	if !ok || typeutil.Callee(info, create) != types.Universe.Lookup("make") ||
		len(create.Args) != 2 || !refersTo(info, create.Args[1], window.size) {
		return false
	}
	dest, value := assigned(body[2])
	grow, ok := value.(*ast.CallExpr)
	slices := window.core.Imports["slices"]
	return ok && hitSelector(info, dest, window.owner, window.data) && slices != nil &&
		origin(typeutil.Callee(info, grow)) == slices.Types.Scope().Lookup("Grow") &&
		len(grow.Args) == 2 && info.Types[grow.Args[0]].IsNil() && refersTo(info, grow.Args[1], next)
}

func checkArenaSizing(core *packages.Package) error {
	target, ok := core.Types.Scope().Lookup("nextArenaSize").(*types.Func)
	if ok && target.Signature().Params().Len() == 1 {
		for _, file := range core.Syntax {
			for _, decl := range file.Decls {
				fn, found := decl.(*ast.FuncDecl)
				if !found || core.TypesInfo.Defs[fn.Name] != target {
					continue
				}
				if fn.Body == nil || !boundedChunk(core.TypesInfo, target.Signature().Params().At(0), fn.Body.List) {
					return fmt.Errorf("%s: nextArenaSize must compute a positive bounded chunk without effects", core.Fset.Position(fn.Pos()))
				}
				return nil
			}
		}
	}
	return fmt.Errorf("%s: missing nextArenaSize", core.PkgPath)
}

func boundedChunk(info *types.Info, size *types.Var, body []ast.Stmt) bool {
	if len(body) != 4 || !refersTo(info, hitResult(body[3]), size) {
		return false
	}
	positive := func(expr ast.Expr) bool {
		value := info.Types[expr].Value
		return value != nil && value.Kind() == constant.Int && constant.Sign(value) > 0
	}
	floor := func(expr ast.Expr) ast.Expr {
		call, ok := expr.(*ast.CallExpr)
		if !ok || typeutil.Callee(info, call) != types.Universe.Lookup("max") || len(call.Args) != 2 || !integerValue(info, call.Args[1], 1) {
			return nil
		}
		return call.Args[0]
	}
	maximum, limit := localRead(info, body[0])
	division, ok := floor(limit).(*ast.BinaryExpr)
	if maximum == nil || !ok || division.Op != token.QUO || !positive(division.X) {
		return false
	}
	width := conversionOperand(info, floor(division.Y), types.Typ[types.Int])
	sizeof, ok := width.(*ast.CallExpr)
	if !ok || typeutil.Callee(info, sizeof) != types.Unsafe.Scope().Lookup("Sizeof") || len(sizeof.Args) != 1 {
		return false
	}
	deref, ok := sizeof.Args[0].(*ast.StarExpr)
	if !ok {
		return false
	}
	value, ok := deref.X.(*ast.CallExpr)
	if !ok || typeutil.Callee(info, value) != types.Universe.Lookup("new") || len(value.Args) != 1 || !info.Types[value.Args[0]].IsType() {
		return false
	}
	first, clamp := assigned(body[1])
	second, result := assigned(body[2])
	if !refersTo(info, first, size) || !refersTo(info, floor(clamp), size) || !refersTo(info, second, size) {
		return false
	}
	minimum, ok := result.(*ast.CallExpr)
	if !ok || typeutil.Callee(info, minimum) != types.Universe.Lookup("min") || len(minimum.Args) != 3 {
		return false
	}
	growth, ok := minimum.Args[0].(*ast.BinaryExpr)
	return ok && growth.Op == token.MUL && refersTo(info, growth.X, size) && integerValue(info, growth.Y, 2) &&
		positive(minimum.Args[1]) && refersTo(info, minimum.Args[2], maximum)
}
