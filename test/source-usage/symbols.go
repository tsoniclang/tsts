package usage

import (
	"fmt"
	"go/ast"
	"go/token"
	"go/types"
	"slices"

	"golang.org/x/tools/go/packages"
	"golang.org/x/tools/go/types/typeutil"
)

type symbolMethods struct {
	create, allocate, initialize, flags, name, share types.Object
}

func checkStorageUses(nodes, core *packages.Package, owners map[string]*packages.Package) error {
	scope := nodes.Types.Scope()
	symbol, pair := declaration(scope, "Symbol"), declaration(scope, "SymbolWithData")
	table, data := declaration(scope, "SymbolMap"), declaration(scope, "symbolData")
	arena := declaration(core.Types.Scope(), "Arena")
	if symbol == nil || pair == nil || table == nil || data == nil || arena == nil {
		return fmt.Errorf("missing symbol storage declarations")
	}
	storage := member(symbol, "data")
	if storage == nil || storage.Exported() {
		return fmt.Errorf("missing private Symbol.data")
	}
	ops := symbolMethods{
		scope.Lookup("NewSymbol"), member(arena, "New"), member(pair, "Initialize"),
		member(symbol, "SetFlags"), member(symbol, "SetName"), member(symbol, "SetSymbolData"),
	}
	if ops.name == nil || ops.share == nil || ops.initialize == nil || ops.create == nil || ops.allocate == nil || ops.flags == nil {
		return fmt.Errorf("missing symbol construction or mutation operations")
	}
	pointer := types.NewPointer(symbol)
	factory, err := freshNodeFactory(nodes)
	if err != nil {
		return err
	}
	storageTypes := storageUses{
		protectedStorage: protectedStorage{arena: "arena", table: "SymbolMap", pair: "SymbolWithData", symbol: "Symbol", data: "symbolData"},
		arena:            arena,
		symbol:           symbol,
		pair:             pair,
		owners:           owners,
	}
	for _, pkg := range owners {
		for _, file := range pkg.Syntax {
			for node, parents := range withParents(file) {
				if kind := storageTypes.implicitCopy(pkg.TypesInfo, node); kind != "" {
					return fmt.Errorf("%s: implicit copy risk for %s storage", pkg.Fset.Position(node.Pos()), kind)
				}
				if expr, ok := node.(ast.Expr); ok {
					value := pkg.TypesInfo.Types[expr]
					if value.IsValue() {
						named, _ := types.Unalias(value.Type).(*types.Named)
						if (named == table || named == pair || named == symbol || named == data) && !ops.freshOrEmbedded(pkg.TypesInfo, expr, parents) {
							return fmt.Errorf("%s: %s used by value", pkg.Fset.Position(node.Pos()), named.Obj().Name())
						}
						if kind := storageTypes.contains(value.Type); kind != "" && !storageReference(pkg.TypesInfo, expr, parents, factory) {
							return fmt.Errorf("%s: copies %s storage", pkg.Fset.Position(node.Pos()), kind)
						}
					}
				}
				switch current := node.(type) {
				case *ast.FuncDecl:
					if current.Recv == nil {
						continue
					}
					receiver := pkg.TypesInfo.TypeOf(current.Recv.List[0].Type)
					if kind := storageTypes.contains(receiver); kind != "" {
						return fmt.Errorf("%s: value receiver copies %s storage", pkg.Fset.Position(current.Pos()), kind)
					}
				case *ast.InterfaceType:
					contract, ok := pkg.TypesInfo.TypeOf(current).(*types.Interface)
					if ok && contract.IsMethodSet() && types.Implements(pointer, contract) {
						for method := range contract.Methods() {
							if method.Name() == ops.name.Name() || method.Name() == ops.share.Name() {
								return fmt.Errorf("%s: indirect symbol writer", pkg.Fset.Position(node.Pos()))
							}
						}
					}
				case *ast.Ident:
					writer := pkg.TypesInfo.Uses[current]
					if writer == storage && !ops.projectsData(pkg.TypesInfo, parents) {
						return fmt.Errorf("%s: symbol data escapes or is replaced", pkg.Fset.Position(node.Pos()))
					}
					if (writer == ops.name || writer == ops.share) && !ops.initializes(pkg.TypesInfo, writer, parents) {
						return fmt.Errorf("%s: %s outside fresh symbol initialization", pkg.Fset.Position(node.Pos()), current.Name)
					}
				}
			}
		}
	}
	return nil
}

func (ops symbolMethods) freshOrEmbedded(info *types.Info, expr ast.Expr, parents []ast.Node) bool {
	if len(parents) < 2 {
		return false
	}
	parent := parents[len(parents)-1]
	address, taking := parent.(*ast.UnaryExpr)
	taking = taking && address.Op == token.AND && address.X == expr
	if literal, ok := expr.(*ast.CompositeLit); ok {
		return taking && len(literal.Elts) == 0
	}
	method, ok := parents[1].(*ast.FuncDecl)
	if !ok || info.Defs[method.Name] != ops.initialize {
		return false
	}
	_, embedded := expr.(*ast.SelectorExpr)
	field, projecting := parent.(*ast.SelectorExpr)
	return embedded && (taking || projecting && field.X == expr)
}

func (ops symbolMethods) projectsData(info *types.Info, parents []ast.Node) bool {
	length := len(parents)
	if length < 2 {
		return false
	}
	if selector, ok := parents[length-2].(*ast.SelectorExpr); ok && selector.X == parents[length-1] {
		return true
	}
	method, ok := parents[1].(*ast.FuncDecl)
	return ok && (info.Defs[method.Name] == ops.share || info.Defs[method.Name] == ops.initialize)
}

func (ops symbolMethods) initializes(info *types.Info, writer types.Object, parents []ast.Node) bool {
	length := len(parents)
	if length < 4 {
		return false
	}
	target, selected := parents[length-1].(*ast.SelectorExpr)
	call, called := parents[length-2].(*ast.CallExpr)
	statement, direct := parents[length-3].(*ast.ExprStmt)
	block, sequenced := parents[length-4].(*ast.BlockStmt)
	if !selected || !called || !direct || !sequenced || call.Fun != target || statement.X != call || len(call.Args) != 1 {
		return false
	}
	position := slices.Index(block.List, ast.Stmt(statement))
	if position < 1 {
		return false
	}
	before := block.List[position-1]
	if field, ok := target.X.(*ast.SelectorExpr); ok {
		assign, ok := before.(*ast.AssignStmt)
		if !ok || assign.Tok != token.ASSIGN || len(assign.Lhs) != 1 || len(assign.Rhs) != 1 {
			return false
		}
		storage, ok := assign.Lhs[0].(*ast.SelectorExpr)
		base, named := field.X.(*ast.Ident)
		return writer == ops.name && info.Types[call.Args[0]].Value != nil && ok && named &&
			info.Uses[field.Sel] == info.Uses[storage.Sel] && refersTo(info, storage.X, info.Uses[base]) &&
			constructor(info, assign.Rhs[0]) == ops.create
	}
	receiver, ok := target.X.(*ast.Ident)
	if !ok {
		return false
	}
	local := info.Uses[receiver]
	if flags, ok := before.(*ast.ExprStmt); ok {
		set, ok := flags.X.(*ast.CallExpr)
		if !ok || position < 2 || typeutil.StaticCallee(info, set) != ops.flags || len(set.Args) != 1 || uses(info, set.Args[0], local) {
			return false
		}
		access, ok := set.Fun.(*ast.SelectorExpr)
		if !ok || !refersTo(info, access.X, local) {
			return false
		}
		before = block.List[position-2]
	}
	assign, ok := before.(*ast.AssignStmt)
	if !ok || len(assign.Rhs) != 1 || freshLocal(info, before, assign.Rhs[0]) != local || uses(info, call.Args[0], local) {
		return false
	}
	value := assign.Rhs[0]
	source := constructor(info, value)
	if writer == ops.share {
		return source == ops.allocate
	}
	if source == ops.create {
		return true
	}
	if source != ops.initialize {
		return false
	}
	path, ok := value.(*ast.CallExpr).Fun.(*ast.SelectorExpr)
	return ok && constructor(info, path.X) == ops.allocate
}

func constructor(info *types.Info, expr ast.Expr) types.Object {
	if call, ok := expr.(*ast.CallExpr); ok && len(call.Args) == 0 {
		if function := typeutil.StaticCallee(info, call); function != nil {
			return function.Origin()
		}
	}
	return nil
}

func uses(info *types.Info, expr ast.Expr, local types.Object) bool {
	for node := range ast.Preorder(expr) {
		if name, ok := node.(*ast.Ident); ok && info.Uses[name] == local {
			return true
		}
	}
	return false
}
