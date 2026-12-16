package usage

import (
	"fmt"
	"go/ast"
	"go/constant"
	"go/types"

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

func checkIndexConsumers(nodes *packages.Package) error {
	scope := nodes.Types.Scope()
	object, ok := scope.Lookup("SymbolMap").(*types.TypeName)
	if !ok || object.IsAlias() {
		return fmt.Errorf("%s: missing SymbolMap", nodes.PkgPath)
	}
	pointer := types.NewPointer(object.Type())
	member := func(name string) types.Object {
		selection, found := types.LookupSelection(pointer, false, nodes.Types, name)
		if !found {
			return nil
		}
		return selection.Obj()
	}
	observed := map[types.Object]bool{}
	for _, name := range []string{"index", "buildIndex", "insertIndex"} {
		entry := member(name)
		if entry == nil {
			return fmt.Errorf("%s: missing SymbolMap.%s", nodes.PkgPath, name)
		}
		observed[entry] = true
	}
	allowed := map[types.Object]bool{scope.Lookup("NewSymbolTableWithCapacity"): true}
	for _, name := range []string{"Find", "setOrAdd", "Delete", "Clone", "Clear", "buildIndex", "insertIndex"} {
		allowed[member(name)] = true
	}
	delete(allowed, nil)
	for _, file := range nodes.Syntax {
		for node, parents := range withParents(file) {
			name, ok := node.(*ast.Ident)
			if !ok || !observed[nodes.TypesInfo.Uses[name]] {
				continue
			}
			if len(parents) >= 2 {
				if decl, ok := parents[1].(*ast.FuncDecl); ok && allowed[nodes.TypesInfo.Defs[decl.Name]] {
					continue
				}
			}
			return fmt.Errorf("%s: unexpected SymbolMap.%s consumer outside the replaced index implementation", nodes.Fset.Position(name.Pos()), name.Name)
		}
	}
	return nil
}
