package usage

import (
	"fmt"
	"go/ast"
	"go/constant"
	"go/token"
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
		{core, "PagedLinkStore", []string{"arena"}, []string{"PagedLinkStore.Get"}},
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
		allowed := make(map[types.Object]string)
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
			allowed[entry] = consumer
		}
		for _, file := range rule.pkg.Syntax {
			for node, parents := range withParents(file) {
				ident, ok := node.(*ast.Ident)
				if !ok || !observed[origin(rule.pkg.TypesInfo.Uses[ident])] {
					continue
				}
				if len(parents) >= 2 {
					if decl, ok := parents[1].(*ast.FuncDecl); ok {
						consumer := allowed[rule.pkg.TypesInfo.Defs[decl.Name]]
						if consumer != "" && permitsUse(rule.pkg.TypesInfo, consumer, parents) {
							continue
						}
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

func permitsUse(info *types.Info, consumer string, parents []ast.Node) bool {
	end := len(parents) - 1
	field, selected := parents[end].(*ast.SelectorExpr)
	if end < 2 || !selected {
		return false
	}
	parent := parents[end-1]
	switch consumer {
	case "Symbol.Name":
		result, ok := parent.(*ast.ReturnStmt)
		return ok && len(result.Results) == 1 && result.Results[0] == field
	case "Symbol.SetName", "makeEntry":
		decl, ok := parents[1].(*ast.FuncDecl)
		set, direct := parent.(*ast.AssignStmt)
		data, nested := field.X.(*ast.SelectorExpr)
		if !ok || !direct || !nested || set.Tok != token.ASSIGN || len(set.Lhs) != 1 || set.Lhs[0] != field || len(set.Rhs) != 1 {
			return false
		}
		function := info.Defs[decl.Name]
		signature, ok := function.Type().(*types.Signature)
		if !ok || signature.Params().Len() == 0 || !refersTo(info, set.Rhs[0], signature.Params().At(0)) {
			return false
		}
		if consumer == "Symbol.SetName" {
			return refersTo(info, data.X, signature.Recv())
		}
		return freshProxy(info, decl.Body, set, data.X, function.Pkg().Scope())
	case "SymbolMap.Len":
		call, ok := parent.(*ast.CallExpr)
		return ok && len(call.Args) == 1 && call.Args[0] == field && refersTo(info, call.Fun, types.Universe.Lookup("len"))
	case "SymbolMap.KeyAt", "SymbolMap.SymbolAt":
		index, ok := parent.(*ast.IndexExpr)
		if !ok || index.X != field {
			return false
		}
		if consumer == "SymbolMap.KeyAt" {
			read, ok := parents[end-2].(*ast.SelectorExpr)
			return ok && read.X == index && info.Uses[read.Sel] == member(declaration(info.Uses[field.Sel].Pkg().Scope(), "Symbol"), "Name")
		}
		return freshLocal(info, parents[end-2], index) != nil
	case "SymbolMap.All", "SymbolMap.Keys", "SymbolMap.Values":
		local := freshLocal(info, parent, field)
		if local == nil {
			return false
		}
		for node, stack := range withParents(parents[1]) {
			if name, ok := node.(*ast.Ident); ok && info.Uses[name] == local {
				loop, ok := stack[len(stack)-1].(*ast.RangeStmt)
				if !ok || loop.X != name {
					return false
				}
			}
		}
	}
	return true
}

func freshProxy(info *types.Info, body *ast.BlockStmt, write *ast.AssignStmt, base ast.Expr, scope *types.Scope) bool {
	for position, statement := range body.List {
		if statement != write || position < 2 {
			continue
		}
		create, ok := body.List[position-2].(*ast.AssignStmt)
		if !ok || len(create.Rhs) != 1 || constructor(info, create.Rhs[0]) != scope.Lookup("NewSymbol") {
			return false
		}
		proxy := freshLocal(info, create, create.Rhs[0])
		flags, ok := body.List[position-1].(*ast.AssignStmt)
		if proxy == nil || !refersTo(info, base, proxy) || !ok || flags.Tok != token.ASSIGN || len(flags.Lhs) != 1 || len(flags.Rhs) != 1 {
			return false
		}
		field, ok := flags.Lhs[0].(*ast.SelectorExpr)
		return ok && refersTo(info, field.X, proxy) && info.Uses[field.Sel] == member(declaration(scope, "Symbol"), "flags") &&
			refersTo(info, flags.Rhs[0], scope.Lookup("SymbolFlagsNameProxy"))
	}
	return false
}

func freshLocal(info *types.Info, node ast.Node, value ast.Expr) types.Object {
	assignment, ok := node.(*ast.AssignStmt)
	if !ok || assignment.Tok != token.DEFINE || len(assignment.Lhs) != 1 || len(assignment.Rhs) != 1 || assignment.Rhs[0] != value {
		return nil
	}
	name, ok := assignment.Lhs[0].(*ast.Ident)
	if !ok {
		return nil
	}
	return info.Defs[name]
}
