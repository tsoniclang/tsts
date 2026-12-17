package usage

import (
	"fmt"
	"go/ast"
	"go/constant"
	"go/token"
	"go/types"
	"strings"

	"golang.org/x/tools/go/packages"
	"golang.org/x/tools/go/types/typeutil"
)

func checkScanner(scanner, text *packages.Package) error {
	letters := func(value int) bool {
		return value >= 'a' && value <= 'z' || value >= 'A' && value <= 'Z'
	}
	identifier := func(value int) bool {
		return letters(value) || value >= '0' && value <= '9' || value == '_' || value == '$'
	}
	if err := scannerPredicate(text, "IsASCIILetter", 1, func(args *types.Tuple, body []ast.Stmt) bool {
		return len(body) == 1 && sameByteSet(text.TypesInfo, hitResult(body[0]), args.At(0), letters)
	}); err != nil {
		return err
	}
	if err := scannerPredicate(scanner, "hasJSDocTag", 2, func(args *types.Tuple, body []ast.Stmt) bool {
		return tagMatch(scanner, args.At(0), args.At(1), body)
	}); err != nil {
		return err
	}
	if err := checkIdentifierTable(scanner, identifier); err != nil {
		return err
	}
	return checkByteCursor(scanner)
}

func scannerPredicate(pkg *packages.Package, name string, count int, accepts func(*types.Tuple, []ast.Stmt) bool) error {
	fn, ok := pkg.Types.Scope().Lookup(name).(*types.Func)
	if ok && fn.Signature().Params().Len() == count {
		for _, file := range pkg.Syntax {
			for _, decl := range file.Decls {
				body, found := decl.(*ast.FuncDecl)
				if !found || pkg.TypesInfo.Defs[body.Name] != fn {
					continue
				}
				if body.Body == nil || !accepts(fn.Signature().Params(), body.Body.List) {
					return fmt.Errorf("%s: changed byte predicate %s", pkg.Fset.Position(body.Pos()), name)
				}
				return nil
			}
		}
	}
	return fmt.Errorf("%s: missing byte predicate %s", pkg.PkgPath, name)
}

func sameByteSet(info *types.Info, expr ast.Expr, input types.Object, want func(int) bool) bool {
	var evaluate func(ast.Expr, int) (bool, bool)
	evaluate = func(expr ast.Expr, value int) (bool, bool) {
		op, ok := ast.Unparen(expr).(*ast.BinaryExpr)
		if !ok {
			return false, false
		}
		switch op.Op {
		case token.LAND, token.LOR:
			left, validLeft := evaluate(op.X, value)
			right, validRight := evaluate(op.Y, value)
			if op.Op == token.LAND {
				return left && right, validLeft && validRight
			}
			return left || right, validLeft && validRight
		case token.EQL, token.GEQ, token.LEQ:
			bound := info.Types[op.Y].Value
			if input != nil && refersTo(info, op.X, input) && bound != nil && bound.Kind() == constant.Int {
				return constant.Compare(constant.MakeInt64(int64(value)), op.Op, bound), true
			}
		}
		return false, false
	}
	for value := -1; value < 256; value++ {
		if got, ok := evaluate(expr, value); !ok || got != want(value) {
			return false
		}
	}
	return true
}

func checkIdentifierTable(pkg *packages.Package, want func(int) bool) error {
	info := pkg.TypesInfo
	scope := pkg.Types.Scope()
	table, ok := scope.Lookup("isASCIIIdentifierPart").(*types.Var)
	owner := declaration(scope, "Scanner")
	if !ok || owner == nil || !types.Identical(table.Type(), types.NewArray(types.Typ[types.Bool], 256)) {
		return fmt.Errorf("%s: missing isASCIIIdentifierPart byte table", pkg.PkgPath)
	}
	reader := member(owner, "scanIdentifier")
	reads := 0
	for _, file := range pkg.Syntax {
		for _, decl := range file.Decls {
			for node, parents := range withParents(decl) {
				name, ok := node.(*ast.Ident)
				if !ok || info.Uses[name] != table {
					continue
				}
				fn, ok := decl.(*ast.FuncDecl)
				if !ok || reader == nil || info.Defs[fn.Name] != reader || !readsIdentifierByte(info, name, parents) {
					return fmt.Errorf("%s: unexpected isASCIIIdentifierPart use", pkg.Fset.Position(name.Pos()))
				}
				reads++
			}
		}
	}
	for _, init := range info.InitOrder {
		if len(init.Lhs) == 1 && init.Lhs[0] == table && reads == 1 && identifierTable(info, table, init.Rhs, want) {
			return nil
		}
	}
	return fmt.Errorf("%s: changed isASCIIIdentifierPart initializer or use", pkg.PkgPath)
}

func readsIdentifierByte(info *types.Info, name *ast.Ident, parents []ast.Node) bool {
	depth := len(parents)
	if depth < 4 {
		return false
	}
	index, ok := parents[depth-1].(*ast.IndexExpr)
	if !ok || index.X != name {
		return false
	}
	result, ok := parents[depth-2].(*ast.ReturnStmt)
	if !ok || hitResult(result) != index {
		return false
	}
	predicate, ok := parents[depth-4].(*ast.FuncLit)
	if !ok || len(predicate.Body.List) != 1 {
		return false
	}
	params := info.TypeOf(predicate).(*types.Signature).Params()
	return params.Len() == 1 && refersTo(info, index.Index, params.At(0))
}

func identifierTable(info *types.Info, table *types.Var, expr ast.Expr, want func(int) bool) bool {
	call, ok := expr.(*ast.CallExpr)
	if !ok || len(call.Args) != 0 {
		return false
	}
	init, ok := call.Fun.(*ast.FuncLit)
	if !ok || len(init.Body.List) != 3 {
		return false
	}
	decl, ok := init.Body.List[0].(*ast.DeclStmt)
	if !ok {
		return false
	}
	group, ok := decl.Decl.(*ast.GenDecl)
	if !ok || group.Tok != token.VAR || len(group.Specs) != 1 {
		return false
	}
	spec := group.Specs[0].(*ast.ValueSpec)
	if len(spec.Names) != 1 || len(spec.Values) != 0 {
		return false
	}
	local := info.Defs[spec.Names[0]]
	loop, ok := init.Body.List[1].(*ast.RangeStmt)
	if local == nil || !types.Identical(local.Type(), table.Type()) || !refersTo(info, hitResult(init.Body.List[2]), local) ||
		!ok || loop.Tok != token.DEFINE || loop.Value != nil || !refersTo(info, loop.X, local) || len(loop.Body.List) != 1 {
		return false
	}
	name, ok := loop.Key.(*ast.Ident)
	if !ok {
		return false
	}
	dest, expr := assigned(loop.Body.List[0])
	index, ok := dest.(*ast.IndexExpr)
	return ok && refersTo(info, index.X, local) && refersTo(info, index.Index, info.Defs[name]) &&
		sameByteSet(info, expr, info.Defs[name], want)
}

func onlyBranch(statement ast.Stmt) (ast.Expr, ast.Stmt) {
	branch, ok := statement.(*ast.IfStmt)
	if !ok || branch.Init != nil || branch.Else != nil || len(branch.Body.List) != 1 {
		return nil, nil
	}
	return branch.Cond, branch.Body.List[0]
}

func tagMatch(pkg *packages.Package, text, tags types.Object, body []ast.Stmt) bool {
	info := pkg.TypesInfo
	if len(body) != 2 || !refersTo(info, hitResult(body[1]), types.Universe.Lookup("false")) {
		return false
	}
	loop, ok := body[0].(*ast.RangeStmt)
	if !ok || loop.Tok != token.DEFINE || !refersTo(info, loop.X, tags) || len(loop.Body.List) != 4 {
		return false
	}
	value, ok := loop.Value.(*ast.Ident)
	if !ok || info.Defs[value] == nil {
		return false
	}
	tag := info.Defs[value]
	guard, skip := onlyBranch(loop.Body.List[0])
	next, ok := skip.(*ast.BranchStmt)
	if !ok || next.Tok != token.CONTINUE || next.Label != nil {
		return false
	}
	not, ok := guard.(*ast.UnaryExpr)
	if !ok || not.Op != token.NOT {
		return false
	}
	match, ok := not.X.(*ast.CallExpr)
	stringsPkg := pkg.Imports["strings"]
	if !ok || stringsPkg == nil || typeutil.Callee(info, match) != stringsPkg.Types.Scope().Lookup("HasPrefix") ||
		len(match.Args) != 2 || !refersTo(info, match.Args[0], text) || !refersTo(info, match.Args[1], tag) {
		return false
	}
	atEnd, accept := onlyBranch(loop.Body.List[1])
	equal, ok := atEnd.(*ast.BinaryExpr)
	if !ok || equal.Op != token.EQL || !byteLength(info, equal.X, text) || !byteLength(info, equal.Y, tag) ||
		!refersTo(info, hitResult(accept), types.Universe.Lookup("true")) {
		return false
	}
	delimiter, read := localRead(info, loop.Body.List[2])
	index, ok := read.(*ast.IndexExpr)
	if !ok || !refersTo(info, index.X, text) || !byteLength(info, index.Index, tag) {
		return false
	}
	condition, result := onlyBranch(loop.Body.List[3])
	return refersTo(info, hitResult(result), types.Universe.Lookup("true")) &&
		sameByteSet(info, condition, delimiter, func(value int) bool {
			return strings.ContainsRune(" \t\n\r}*", rune(value))
		})
}

func checkByteCursor(pkg *packages.Package) error {
	info := pkg.TypesInfo
	state := declaration(pkg.Types.Scope(), "ScannerState")
	if state == nil {
		return fmt.Errorf("%s: missing ScannerState", pkg.PkgPath)
	}
	pos := member(state, "pos")
	err := checkPointerMethod(pkg, "Scanner", "char", 0, 1, func(owner *types.Named, sig *types.Signature, body []ast.Stmt) bool {
		if len(body) != 2 || !integerValue(info, hitResult(body[1]), -1) {
			return false
		}
		before, read := onlyBranch(body[0])
		limit, ok := before.(*ast.BinaryExpr)
		if !ok || limit.Op != token.LSS || !hitSelector(info, limit.X, sig.Recv(), pos) || !hitSelector(info, limit.Y, sig.Recv(), member(owner, "end")) {
			return false
		}
		index, ok := conversionOperand(info, hitResult(read), types.Typ[types.Rune]).(*ast.IndexExpr)
		return ok && hitSelector(info, index.X, sig.Recv(), member(owner, "text")) && hitSelector(info, index.Index, sig.Recv(), pos)
	})
	if err != nil {
		return err
	}
	return checkPointerMethod(pkg, "Scanner", "scanASCIIWhile", 1, 0, func(owner *types.Named, sig *types.Signature, body []ast.Stmt) bool {
		if len(body) != 4 {
			return false
		}
		text, read := localRead(info, body[0])
		window, ok := read.(*ast.SliceExpr)
		if !ok || text == nil || window.Slice3 || !hitSelector(info, window.X, sig.Recv(), member(owner, "text")) ||
			!hitSelector(info, window.Low, sig.Recv(), pos) || !hitSelector(info, window.High, sig.Recv(), member(owner, "end")) {
			return false
		}
		index, start := localRead(info, body[1])
		loop, ok := body[2].(*ast.ForStmt)
		if !ok || index == nil || !zeroInteger(info, start) || loop.Init != nil || loop.Post != nil || len(loop.Body.List) != 3 {
			return false
		}
		rangeCheck, ok := loop.Cond.(*ast.BinaryExpr)
		if !ok || rangeCheck.Op != token.LSS || !refersTo(info, rangeCheck.X, index) || !byteLength(info, rangeCheck.Y, text) {
			return false
		}
		value, access := localRead(info, loop.Body.List[0])
		slot, ok := access.(*ast.IndexExpr)
		if !ok || value == nil || !refersTo(info, slot.X, text) || !refersTo(info, slot.Index, index) {
			return false
		}
		condition, exit := onlyBranch(loop.Body.List[1])
		stop, ok := exit.(*ast.BranchStmt)
		if !ok || stop.Tok != token.BREAK || stop.Label != nil || !asciiStop(info, condition, value, sig.Params().At(0)) {
			return false
		}
		step, ok := loop.Body.List[2].(*ast.IncDecStmt)
		if !ok || step.Tok != token.INC || !refersTo(info, step.X, index) {
			return false
		}
		advance, ok := body[3].(*ast.AssignStmt)
		return ok && advance.Tok == token.ADD_ASSIGN && len(advance.Lhs) == 1 && len(advance.Rhs) == 1 &&
			hitSelector(info, advance.Lhs[0], sig.Recv(), pos) && refersTo(info, advance.Rhs[0], index)
	})
}

func asciiStop(info *types.Info, expr ast.Expr, value, predicate types.Object) bool {
	condition, ok := expr.(*ast.BinaryExpr)
	if !ok || condition.Op != token.LOR {
		return false
	}
	high, ok := condition.X.(*ast.BinaryExpr)
	if !ok || high.Op != token.GEQ || !refersTo(info, high.X, value) || !integerValue(info, high.Y, 128) {
		return false
	}
	not, ok := condition.Y.(*ast.UnaryExpr)
	if !ok || not.Op != token.NOT {
		return false
	}
	call, ok := not.X.(*ast.CallExpr)
	return ok && refersTo(info, call.Fun, predicate) && len(call.Args) == 1 && refersTo(info, call.Args[0], value)
}
