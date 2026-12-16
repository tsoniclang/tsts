package usage

import (
	"fmt"
	"go/ast"
	"go/token"
	"go/types"

	"golang.org/x/tools/go/packages"
	"golang.org/x/tools/go/types/typeutil"
)

type protectedStorage map[types.Type]string

func (storage protectedStorage) contains(typ types.Type) string {
	typ = types.Unalias(typ)
	if cached, ok := storage[typ]; ok {
		return cached
	}
	if named, ok := typ.(*types.Named); ok {
		if kind := storage[named.Origin()]; kind != "" {
			return kind
		}
	}
	var kind string
	switch layout := typ.Underlying().(type) {
	case *types.Struct:
		for field := range layout.Fields() {
			if kind = storage.contains(field.Type()); kind != "" {
				break
			}
		}
	case *types.Array:
		kind = storage.contains(layout.Elem())
	default:
		return ""
	}
	storage[typ] = kind
	return kind
}

func (storage protectedStorage) elements(typ types.Type) string {
	switch elements := typ.Underlying().(type) {
	case *types.Slice:
		return storage.contains(elements.Elem())
	case *types.Array:
		return storage.contains(elements.Elem())
	case *types.Pointer:
		if array, ok := elements.Elem().Underlying().(*types.Array); ok {
			return storage.contains(array.Elem())
		}
	}
	return ""
}

type storageUses struct {
	protectedStorage
	arena, symbol, pair *types.Named
	owners              map[string]*packages.Package
}

func (storage storageUses) implicitCopy(info *types.Info, node ast.Node) string {
	switch current := node.(type) {
	case *ast.Ident:
		instance, ok := info.Instances[current]
		if !ok {
			return ""
		}
		target := info.Uses[current]
		for index := range instance.TypeArgs.Len() {
			argument := instance.TypeArgs.At(index)
			if kind := storage.contains(argument); kind != "" {
				if target == storage.arena.Obj() && (types.Identical(argument, storage.symbol) || types.Identical(argument, storage.pair)) {
					continue
				}
				if !pointerOnly(target, index, storage.owners) {
					return kind
				}
			}
			if kind := storage.elements(argument); kind != "" {
				return kind
			}
		}
	case *ast.RangeStmt:
		if current.Value != nil {
			return storage.elements(info.TypeOf(current.X))
		}
	case *ast.CallExpr:
		if len(current.Args) < 2 {
			return ""
		}
		name, ok := ast.Unparen(current.Fun).(*ast.Ident)
		if ok && (info.Uses[name] == types.Universe.Lookup("copy") || info.Uses[name] == types.Universe.Lookup("append")) {
			return storage.elements(info.TypeOf(current.Args[0]))
		}
	}
	return ""
}

func pointerOnly(target types.Object, index int, owners map[string]*packages.Package) bool {
	function, ok := target.(*types.Func)
	if !ok || function.Pkg() == nil {
		return false
	}
	pkg := owners[function.Pkg().Path()]
	if pkg == nil {
		return false
	}
	for _, file := range pkg.Syntax {
		for _, item := range file.Decls {
			decl, ok := item.(*ast.FuncDecl)
			if !ok || pkg.TypesInfo.Defs[decl.Name] != function || decl.Body == nil {
				continue
			}
			storage := protectedStorage{function.Signature().TypeParams().At(index): "parameter"}
			for node := range ast.Preorder(decl.Body) {
				switch expr := node.(type) {
				case *ast.CallExpr:
					name, ok := ast.Unparen(expr.Fun).(*ast.Ident)
					if !ok {
						return false
					}
					if _, ok := pkg.TypesInfo.Uses[name].(*types.Builtin); !ok {
						return false
					}
				case *ast.Ident:
					if _, ok := pkg.TypesInfo.Instances[expr]; ok {
						return false
					}
				}
				if expr, ok := node.(ast.Expr); ok {
					value := pkg.TypesInfo.Types[expr]
					if value.IsValue() && (storage.contains(value.Type) != "" || storage.elements(value.Type) != "") {
						return false
					}
				}
			}
			return true
		}
	}
	return false
}

func storageReference(info *types.Info, expr ast.Expr, parents []ast.Node, factory *types.Func) bool {
	switch value := expr.(type) {
	case *ast.CompositeLit:
		return true
	case *ast.StarExpr:
		if call, ok := value.X.(*ast.CallExpr); ok && typeutil.StaticCallee(info, call) == factory {
			return true
		}
	}
	switch parent := parents[len(parents)-1].(type) {
	case *ast.UnaryExpr:
		return parent.Op == token.AND
	case *ast.AssignStmt:
		return parent.Tok == token.ASSIGN && len(parent.Lhs) == 1 && parent.Lhs[0] == expr
	case *ast.SelectorExpr:
		selection := info.Selections[parent]
		if selection == nil || parent.X != expr {
			return false
		}
		if selection.Kind() == types.FieldVal {
			return true
		}
		method, ok := selection.Obj().(*types.Func)
		return ok && isPointer(method.Signature().Recv().Type())
	}
	return false
}

func isPointer(typ types.Type) bool {
	_, ok := types.Unalias(typ).(*types.Pointer)
	return ok
}

func freshNodeFactory(nodes *packages.Package) (*types.Func, error) {
	factory, ok := nodes.Types.Scope().Lookup("NewNodeFactory").(*types.Func)
	if !ok {
		return nil, fmt.Errorf("missing ast.NewNodeFactory")
	}
	for _, file := range nodes.Syntax {
		for _, item := range file.Decls {
			decl, ok := item.(*ast.FuncDecl)
			if !ok || nodes.TypesInfo.Defs[decl.Name] != factory || decl.Body == nil || len(decl.Body.List) != 1 {
				continue
			}
			result, ok := decl.Body.List[0].(*ast.ReturnStmt)
			if !ok || len(result.Results) != 1 {
				continue
			}
			address, ok := result.Results[0].(*ast.UnaryExpr)
			if !ok || address.Op != token.AND {
				continue
			}
			if _, ok := address.X.(*ast.CompositeLit); ok {
				return factory, nil
			}
		}
	}
	return nil, fmt.Errorf("%s: node factory must return a fresh literal", nodes.Fset.Position(factory.Pos()))
}
