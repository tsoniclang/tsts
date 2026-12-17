package usage

import (
	"fmt"
	"go/ast"
	"go/token"
	"go/types"

	"golang.org/x/tools/go/packages"
)

func checkSymbolKeys(pkg *packages.Package) error {
	info, scope := pkg.TypesInfo, pkg.Types.Scope()
	symbol, data := declaration(scope, "Symbol"), declaration(scope, "symbolData")
	pair := declaration(scope, "SymbolWithData")
	if symbol == nil || data == nil || pair == nil {
		return fmt.Errorf("%s: missing symbol key storage", pkg.PkgPath)
	}
	name := member(symbol, "Name")
	if err := checkPointerMethod(pkg, "SymbolMap", "KeyAt", 1, 1, func(owner *types.Named, sig *types.Signature, body []ast.Stmt) bool {
		if len(body) != 1 {
			return false
		}
		call, ok := hitResult(body[0]).(*ast.CallExpr)
		if !ok || name == nil || constructor(info, call) != name {
			return false
		}
		method, ok := call.Fun.(*ast.SelectorExpr)
		if !ok {
			return false
		}
		slot, ok := method.X.(*ast.IndexExpr)
		return ok && hitSelector(info, slot.X, sig.Recv(), member(owner, "entries")) &&
			refersTo(info, slot.Index, sig.Params().At(0))
	}); err != nil {
		return err
	}
	dataField := func(expr ast.Expr, base types.Object, field string) bool {
		read, ok := expr.(*ast.SelectorExpr)
		return ok && info.Uses[read.Sel] == member(data, field) && hitSelector(info, read.X, base, member(symbol, "data"))
	}
	if err := checkPointerMethod(pkg, "Symbol", "Name", 0, 1, func(_ *types.Named, sig *types.Signature, body []ast.Stmt) bool {
		return len(body) == 1 && dataField(hitResult(body[0]), sig.Recv(), "name")
	}); err != nil {
		return fmt.Errorf("unexpected symbolData.name read: %w", err)
	}
	if err := checkSymbolAllocation(pkg, pair, symbol); err != nil {
		return err
	}
	err := checkResultFunction(pkg, "makeEntry", 2, func(args *types.Tuple, body []ast.Stmt) bool {
		if len(body) != 6 {
			return false
		}
		key, value := args.At(0), args.At(1)
		condition, direct := onlyBranch(body[0])
		match, ok := condition.(*ast.BinaryExpr)
		if !ok || match.Op != token.EQL || !refersTo(info, hitResult(direct), value) {
			return false
		}
		keyExpr, nameExpr := match.X, match.Y
		if refersTo(info, nameExpr, key) {
			keyExpr, nameExpr = nameExpr, keyExpr
		}
		call, ok := nameExpr.(*ast.CallExpr)
		if !ok || !refersTo(info, keyExpr, key) || len(call.Args) != 0 || !hitSelector(info, call.Fun, value, name) {
			return false
		}
		proxy, create := localRead(info, body[1])
		flags, tag := assigned(body[2])
		storedKey, writtenKey := assigned(body[3])
		parent, target := assigned(body[4])
		return proxy != nil && constructor(info, create) == scope.Lookup("NewSymbol") &&
			hitSelector(info, flags, proxy, member(symbol, "flags")) && refersTo(info, tag, scope.Lookup("SymbolFlagsNameProxy")) &&
			dataField(storedKey, proxy, "name") && refersTo(info, writtenKey, key) &&
			dataField(parent, proxy, "parent") && refersTo(info, target, value) && refersTo(info, hitResult(body[5]), proxy)
	})
	if err != nil {
		return fmt.Errorf("unexpected symbolData.name proxy: %w", err)
	}
	return nil
}

func checkSymbolAllocation(pkg *packages.Package, pair, symbol *types.Named) error {
	info := pkg.TypesInfo
	if err := checkPointerMethod(pkg, "SymbolWithData", "Initialize", 0, 1, func(owner *types.Named, sig *types.Signature, body []ast.Stmt) bool {
		if len(body) != 2 {
			return false
		}
		slot, value := assigned(body[0])
		data, ok := slot.(*ast.SelectorExpr)
		if !ok || info.Uses[data.Sel] != member(symbol, "data") || !hitSelector(info, data.X, sig.Recv(), member(owner, "s")) {
			return false
		}
		address := func(expr ast.Expr, field string) bool {
			ref, ok := expr.(*ast.UnaryExpr)
			return ok && ref.Op == token.AND && hitSelector(info, ref.X, sig.Recv(), member(owner, field))
		}
		return address(value, "d") && address(hitResult(body[1]), "s")
	}); err != nil {
		return err
	}
	return checkResultFunction(pkg, "NewSymbol", 0, func(_ *types.Tuple, body []ast.Stmt) bool {
		if len(body) != 1 {
			return false
		}
		call, ok := hitResult(body[0]).(*ast.CallExpr)
		if !ok || constructor(info, call) != member(pair, "Initialize") {
			return false
		}
		method, ok := call.Fun.(*ast.SelectorExpr)
		if !ok {
			return false
		}
		address, ok := ast.Unparen(method.X).(*ast.UnaryExpr)
		if !ok || address.Op != token.AND {
			return false
		}
		literal, ok := address.X.(*ast.CompositeLit)
		return ok && len(literal.Elts) == 0 && types.Identical(info.TypeOf(literal), pair)
	})
}
