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

func checkPhysicalReader(physical, shared *packages.Package) error {
	owner, ok := physical.Types.Scope().Lookup("osFS").(*types.TypeName)
	if !ok || owner.IsAlias() {
		return fmt.Errorf("%s: expected private osFS", physical.PkgPath)
	}
	common, ok := shared.Types.Scope().Lookup("Common").(*types.TypeName)
	if !ok || common.IsAlias() {
		return fmt.Errorf("%s: expected Common", shared.PkgPath)
	}
	singleton, ok := physical.Types.Scope().Lookup("osVFS").(*types.Var)
	if !ok || !types.IsInterface(singleton.Type()) {
		return fmt.Errorf("%s: expected interface-valued osVFS", physical.PkgPath)
	}
	literal, err := physicalRoot(physical, singleton, owner, common)
	if err != nil {
		return err
	}
	for _, file := range physical.Syntax {
		for node, parents := range withParents(file) {
			ident, ok := node.(*ast.Ident)
			if !ok {
				continue
			}
			switch physical.TypesInfo.Uses[ident] {
			case owner:
				if ident != literal.Type && !receiverType(ident, parents) {
					return violation(physical, ident, "osFS used outside its sole constructor or a method receiver")
				}
			case singleton:
				if !returnsSingleton(physical, ident, parents) {
					return violation(physical, ident, "osVFS used outside the FS result")
				}
			}
		}
	}
	if err := checkReceivers(physical, owner, common); err != nil {
		return err
	}
	return checkReceivers(shared, common, common)
}

func violation(pkg *packages.Package, node ast.Node, reason string) error {
	return fmt.Errorf("%s: physical ReadFile: %s", pkg.Fset.PositionFor(node.Pos(), false), reason)
}

func fieldValue(literal *ast.CompositeLit, field string) ast.Expr {
	for _, element := range literal.Elts {
		if pair, ok := element.(*ast.KeyValueExpr); ok {
			if key, ok := pair.Key.(*ast.Ident); ok && key.Name == field {
				return pair.Value
			}
		}
	}
	return nil
}

func physicalRoot(pkg *packages.Package, singleton *types.Var, owner, common *types.TypeName) (*ast.CompositeLit, error) {
	for _, init := range pkg.TypesInfo.InitOrder {
		if len(init.Lhs) != 1 || init.Lhs[0] != singleton {
			continue
		}
		address, ok := ast.Unparen(init.Rhs).(*ast.UnaryExpr)
		if !ok || address.Op != token.AND {
			return nil, violation(pkg, init.Rhs, "osVFS must take the address of the sole osFS literal")
		}
		literal, ok := ast.Unparen(address.X).(*ast.CompositeLit)
		if !ok || !types.Identical(pkg.TypesInfo.TypeOf(literal), owner.Type()) {
			return nil, violation(pkg, address, "osVFS does not own an osFS")
		}
		base, ok := fieldValue(literal, "common").(*ast.CompositeLit)
		if !ok || !types.Identical(pkg.TypesInfo.TypeOf(base), common.Type()) {
			return nil, violation(pkg, literal, "osFS.common must be an explicit VFS Common")
		}
		provider := fieldValue(base, "RootFor")
		if provider == nil {
			return nil, violation(pkg, base, "missing root provider")
		}
		var name *ast.Ident
		switch expr := ast.Unparen(provider).(type) {
		case *ast.SelectorExpr:
			name = expr.Sel
		case *ast.Ident:
			name = expr
		}
		target, ok := pkg.TypesInfo.Uses[name].(*types.Func)
		if !ok || target.Pkg() == nil || target.Pkg().Path() != "os" || target != target.Pkg().Scope().Lookup("DirFS") {
			return nil, violation(pkg, provider, "RootFor must resolve directly to os.DirFS")
		}
		return literal, nil
	}
	return nil, fmt.Errorf("%s: missing osVFS initializer", pkg.PkgPath)
}

func receiverType(name *ast.Ident, parents []ast.Node) bool {
	if len(parents) < 4 {
		return false
	}
	method, ok := parents[len(parents)-4].(*ast.FuncDecl)
	if !ok || method.Recv == nil || len(method.Recv.List) != 1 {
		return false
	}
	pointer, ok := method.Recv.List[0].Type.(*ast.StarExpr)
	return ok && pointer.X == name
}

func returnsSingleton(pkg *packages.Package, name *ast.Ident, parents []ast.Node) bool {
	if len(parents) != 4 {
		return false
	}
	method, ok := parents[1].(*ast.FuncDecl)
	if !ok || pkg.TypesInfo.Defs[method.Name] != pkg.Types.Scope().Lookup("FS") {
		return false
	}
	result, ok := parents[3].(*ast.ReturnStmt)
	return ok && len(result.Results) == 1 && result.Results[0] == name
}

func checkReceivers(pkg *packages.Package, owner, common *types.TypeName) error {
	rootChecked, readChecked := false, false
	for _, file := range pkg.Syntax {
		for _, decl := range file.Decls {
			method, ok := decl.(*ast.FuncDecl)
			if !ok || method.Recv == nil {
				continue
			}
			function, ok := pkg.TypesInfo.Defs[method.Name].(*types.Func)
			if !ok {
				return violation(pkg, method, "method identity is absent")
			}
			receiver := function.Signature().Recv()
			if !types.Identical(receiver.Type(), types.NewPointer(owner.Type())) {
				continue
			}
			if method.Body == nil {
				return violation(pkg, method, "missing receiver implementation")
			}
			splitsRoot := owner == common && function.Name() == "RootAndPath"
			if function.Name() == "ReadFile" && owner == common {
				if !readsSplitPath(pkg, method.Body.List, function.Signature()) {
					return violation(pkg, method, "Common.ReadFile must read the original split path via io/fs.ReadFile and decode the complete unmodified result")
				}
				readChecked = true
			}
			for node, parents := range withParents(method.Body) {
				if ident, ok := node.(*ast.Ident); ok && pkg.TypesInfo.Uses[ident] == receiver {
					if !permittedRead(pkg.TypesInfo, ident, parents, owner, common) {
						return violation(pkg, ident, "receiver or root can be replaced or escape")
					}
				}
				if !splitsRoot {
					continue
				}
				switch result := node.(type) {
				case *ast.DeferStmt:
					return violation(pkg, result, "a deferred operation could change the reported root")
				case *ast.ReturnStmt:
					if !returnsSameRoot(pkg.TypesInfo, result, receiver) {
						return violation(pkg, result, "RootAndPath must return the filesystem for the reported root")
					}
					rootChecked = true
				}
			}
		}
	}
	if owner == common && !(rootChecked && readChecked) {
		return fmt.Errorf("%s: missing root split or common read", pkg.PkgPath)
	}
	return nil
}

func permittedRead(info *types.Info, receiver *ast.Ident, parents []ast.Node, owner, common *types.TypeName) bool {
	if len(parents) < 2 {
		return false
	}
	selector, ok := parents[len(parents)-1].(*ast.SelectorExpr)
	if !ok || selector.X != receiver {
		return false
	}
	use := parents[len(parents)-2]
	if owner != common && selector.Sel.Name == "common" {
		if len(parents) < 3 || !types.Identical(info.TypeOf(selector), common.Type()) {
			return false
		}
		child, ok := use.(*ast.SelectorExpr)
		if !ok || child.X != selector {
			return false
		}
		selector, use = child, parents[len(parents)-3]
	}
	if owner == common && selector.Sel.Name == "IsReparsePoint" {
		if test, ok := use.(*ast.BinaryExpr); ok && test.Op == token.NEQ {
			return true
		}
	}
	call, ok := use.(*ast.CallExpr)
	if !ok || call.Fun != selector {
		return false
	}
	selection := info.Selections[selector]
	if selection == nil || len(selection.Index()) != 1 {
		return false
	}
	return selection.Kind() == types.MethodVal || owner == common &&
		(selector.Sel.Name == "RootFor" || selector.Sel.Name == "IsReparsePoint")
}

func returnsSameRoot(info *types.Info, result *ast.ReturnStmt, receiver *types.Var) bool {
	if len(result.Results) != 3 {
		return false
	}
	call, ok := result.Results[0].(*ast.CallExpr)
	if !ok || len(call.Args) != 1 {
		return false
	}
	provider, ok := call.Fun.(*ast.SelectorExpr)
	if !ok || provider.Sel.Name != "RootFor" || !refersTo(info, provider.X, receiver) {
		return false
	}
	path, ok := call.Args[0].(*ast.CallExpr)
	if !ok || len(path.Args) != 0 {
		return false
	}
	root, ok := result.Results[1].(*ast.Ident)
	if !ok || info.Uses[root] == nil {
		return false
	}
	text, ok := path.Fun.(*ast.SelectorExpr)
	return ok && text.Sel.Name == "AsString" && refersTo(info, text.X, info.Uses[root])
}

func refersTo(info *types.Info, expr ast.Expr, object types.Object) bool {
	ident, ok := expr.(*ast.Ident)
	return ok && info.Uses[ident] == object
}

func readsSplitPath(pkg *packages.Package, statements []ast.Stmt, signature *types.Signature) bool {
	if len(statements) != 7 || signature.Params().Len() != 1 {
		return false
	}
	info := pkg.TypesInfo
	files, split := readOperation(info, statements[0], 3)
	if split == nil || len(split.Args) != 1 || !methodOn(info, split, signature.Recv(), "RootAndPath") {
		return false
	}
	path, ok := split.Args[0].(*ast.CallExpr)
	if !ok || len(path.Args) != 0 || !methodOn(info, path, signature.Params().At(0), "AsPath") ||
		files[0] == nil || files[2] == nil || !emptyRead(info, statements[1], files[0], token.EQL, false) {
		return false
	}
	result, read := readOperation(info, statements[2], 2)
	if read == nil || len(read.Args) != 2 || !refersTo(info, read.Args[0], files[0]) || !refersTo(info, read.Args[1], files[2]) {
		return false
	}
	target := typeutil.StaticCallee(info, read)
	if target == nil || target.Pkg() == nil || target.Pkg().Path() != "io/fs" || target != target.Pkg().Scope().Lookup("ReadFile") {
		return false
	}
	data, failure := result[0], result[1]
	if data == nil || failure == nil || !emptyRead(info, statements[3], failure, token.NEQ, false) ||
		!emptyRead(info, statements[4], data, token.EQL, true) {
		return false
	}
	text, conversion := localRead(info, statements[5])
	view, ok := conversion.(*ast.CallExpr)
	if text == nil || !ok || len(view.Args) != 2 || typeutil.Callee(info, view) != types.Unsafe.Scope().Lookup("String") ||
		!byteLength(info, view.Args[1], data) {
		return false
	}
	address, ok := view.Args[0].(*ast.UnaryExpr)
	if !ok || address.Op != token.AND {
		return false
	}
	start, ok := address.X.(*ast.IndexExpr)
	if !ok || !refersTo(info, start.X, data) || !zeroInteger(info, start.Index) {
		return false
	}
	decode, ok := hitResult(statements[6]).(*ast.CallExpr)
	return ok && len(decode.Args) == 1 && refersTo(info, decode.Args[0], text) &&
		typeutil.StaticCallee(info, decode) == pkg.Types.Scope().Lookup("decodeBytes")
}

func readOperation(info *types.Info, statement ast.Stmt, count int) ([]types.Object, *ast.CallExpr) {
	assign, ok := statement.(*ast.AssignStmt)
	if !ok || assign.Tok != token.DEFINE || len(assign.Lhs) != count || len(assign.Rhs) != 1 {
		return nil, nil
	}
	results := make([]types.Object, count)
	for index, lhs := range assign.Lhs {
		name, ok := lhs.(*ast.Ident)
		if !ok {
			return nil, nil
		}
		results[index] = info.Defs[name]
	}
	call, _ := assign.Rhs[0].(*ast.CallExpr)
	return results, call
}

func methodOn(info *types.Info, call *ast.CallExpr, receiver types.Object, name string) bool {
	access, ok := call.Fun.(*ast.SelectorExpr)
	if !ok || !refersTo(info, access.X, receiver) {
		return false
	}
	selected := info.Selections[access]
	return selected != nil && selected.Kind() == types.MethodVal && len(selected.Index()) == 1 && selected.Obj().Name() == name
}

func byteLength(info *types.Info, expression ast.Expr, data types.Object) bool {
	call, ok := expression.(*ast.CallExpr)
	return ok && typeutil.Callee(info, call) == types.Universe.Lookup("len") &&
		len(call.Args) == 1 && refersTo(info, call.Args[0], data)
}

func zeroInteger(info *types.Info, expression ast.Expr) bool {
	value := info.Types[expression].Value
	return value != nil && value.Kind() == constant.Int && constant.Sign(value) == 0
}

func emptyRead(info *types.Info, statement ast.Stmt, subject types.Object, operator token.Token, success bool) bool {
	branch, ok := statement.(*ast.IfStmt)
	if !ok || branch.Init != nil || branch.Else != nil || len(branch.Body.List) != 1 {
		return false
	}
	test, ok := ast.Unparen(branch.Cond).(*ast.BinaryExpr)
	if !ok || test.Op != operator {
		return false
	}
	if success {
		if !byteLength(info, test.X, subject) || !zeroInteger(info, test.Y) {
			return false
		}
	} else if !refersTo(info, test.X, subject) || !info.Types[test.Y].IsNil() {
		return false
	}
	result, ok := branch.Body.List[0].(*ast.ReturnStmt)
	if !ok || len(result.Results) != 2 {
		return false
	}
	text, status := info.Types[result.Results[0]].Value, info.Types[result.Results[1]].Value
	return text != nil && text.Kind() == constant.String && constant.StringVal(text) == "" &&
		status != nil && status.Kind() == constant.Bool && constant.BoolVal(status) == success
}
