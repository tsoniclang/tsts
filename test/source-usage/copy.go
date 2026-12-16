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
