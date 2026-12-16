package usage

import (
	"fmt"
	"go/ast"
	"go/constant"
	"go/types"
	"strings"

	"golang.org/x/tools/go/packages"
)

func checkLinkGeometry(core, nodes, checker *packages.Package) error {
	for _, expected := range []struct {
		pkg   *packages.Package
		name  string
		value uint64
	}{
		{core, "LinkPageShift", 8},
		{core, "LinkPageSize", 256},
		{core, "LinkPageMask", 255},
		{nodes, "BlockIdOffset", 1 << 48},
		{nodes, "BlockIdSize", 256},
		{checker, "maxPageLinkCount", 1 << 24},
	} {
		declaration, ok := expected.pkg.Types.Scope().Lookup(expected.name).(*types.Const)
		if !ok || declaration.Val().Kind() != constant.Int {
			return fmt.Errorf("%s: expected integer constant %s", expected.pkg.PkgPath, expected.name)
		}
		value, exact := constant.Uint64Val(declaration.Val())
		if !exact || value != expected.value {
			return fmt.Errorf("%s: checker links require %s = %d", expected.pkg.Fset.Position(declaration.Pos()), expected.name, expected.value)
		}
	}
	return nil
}

func origin(obj types.Object) types.Object {
	switch typed := obj.(type) {
	case *types.Var:
		return typed.Origin()
	case *types.Func:
		return typed.Origin()
	}
	return obj
}

func member(owner *types.Named, name string) types.Object {
	selection, found := types.LookupSelection(types.NewPointer(owner), false, owner.Obj().Pkg(), name)
	if !found || len(selection.Index()) != 1 {
		return nil
	}
	return origin(selection.Obj())
}

func checkStorage(nodes, core, binder *packages.Package) error {
	for _, rule := range []struct {
		pkg       *packages.Package
		owner     string
		private   []string
		consumers []string
	}{
		{nodes, "SymbolMap", []string{"index", "buildIndex", "insertIndex"}, []string{
			"NewSymbolTableWithCapacity", "SymbolMap.Find", "SymbolMap.setOrAdd", "SymbolMap.Delete",
			"SymbolMap.Clone", "SymbolMap.Clear", "SymbolMap.buildIndex", "SymbolMap.insertIndex",
		}},
		{nodes, "SymbolMap", []string{"entries"}, []string{
			"NewSymbolTableWithCapacity", "SymbolMap.Find", "SymbolMap.setOrAdd", "SymbolMap.Delete",
			"SymbolMap.Clone", "SymbolMap.Clear", "SymbolMap.buildIndex", "SymbolMap.KeyAt",
			"SymbolMap.SymbolAt", "SymbolMap.Len", "SymbolMap.All", "SymbolMap.Keys", "SymbolMap.Values",
		}},
		{nodes, "SymbolWithData", []string{"s", "d"}, []string{"SymbolWithData.Initialize"}},
		{nodes, "symbolData", []string{"name"}, []string{"Symbol.SetName", "Symbol.Name", "makeEntry"}},
		{core, "Arena", []string{"data"}, []string{"Arena.New", "Arena.NewSlice"}},
		{core, "LinkStore", []string{"arena"}, []string{"LinkStore.Get"}},
		{binder, "Binder", []string{"singleDeclarationsArena"}, []string{"Binder.newSingleDeclaration"}},
	} {
		scope := rule.pkg.Types.Scope()
		owner := declaration(scope, rule.owner)
		if owner == nil {
			return fmt.Errorf("%s: missing %s", rule.pkg.PkgPath, rule.owner)
		}
		observed := make(map[types.Object]bool)
		for _, field := range rule.private {
			entry := member(owner, field)
			if entry == nil || entry.Exported() {
				return fmt.Errorf("%s: missing private %s.%s", rule.pkg.PkgPath, rule.owner, field)
			}
			observed[entry] = true
		}
		allowed := make(map[types.Object]bool)
		for _, consumer := range rule.consumers {
			var entry types.Object
			if receiver, method, found := strings.Cut(consumer, "."); found {
				if parent := declaration(scope, receiver); parent != nil {
					entry = member(parent, method)
				}
			} else {
				entry = scope.Lookup(consumer)
			}
			if _, ok := entry.(*types.Func); !ok {
				return fmt.Errorf("%s: missing consumer %s", rule.pkg.PkgPath, consumer)
			}
			allowed[entry] = true
		}
		for _, file := range rule.pkg.Syntax {
			for node, parents := range withParents(file) {
				ident, ok := node.(*ast.Ident)
				if !ok || !observed[origin(rule.pkg.TypesInfo.Uses[ident])] {
					continue
				}
				if len(parents) >= 2 {
					if decl, ok := parents[1].(*ast.FuncDecl); ok && allowed[rule.pkg.TypesInfo.Defs[decl.Name]] {
						continue
					}
				}
				return fmt.Errorf("%s: unexpected %s.%s consumer", rule.pkg.Fset.Position(ident.Pos()), rule.owner, ident.Name)
			}
		}
	}
	return nil
}

func declaration(scope *types.Scope, name string) *types.Named {
	object, ok := scope.Lookup(name).(*types.TypeName)
	if !ok || object.IsAlias() {
		return nil
	}
	declared, _ := object.Type().(*types.Named)
	return declared
}
