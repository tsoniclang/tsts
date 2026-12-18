package usage

import (
	"go/ast"
	"go/constant"
	"go/token"
	"go/types"

	"golang.org/x/tools/go/packages"
	"golang.org/x/tools/go/types/typeutil"
)

type keyEncoding struct {
	pkg     *packages.Package
	builder *types.Named
	recv    *types.Var
}

func checkKeyEncoding(pkg *packages.Package) error {
	for _, name := range []string{
		"writeType", "writeInt", "writeSymbol", "writeTypes", "writeAlias",
		"writeByte", "writeUint32", "writeUint64", "reserve", "spill", "hash",
	} {
		params, results := 1, 0
		if name == "spill" || name == "hash" {
			params = 0
		}
		if name == "hash" {
			results = 1
		}
		err := checkPointerMethod(pkg, "keyBuilder", name, params, results, func(owner *types.Named, sig *types.Signature, body []ast.Stmt) bool {
			encoding := keyEncoding{pkg, owner, sig.Recv()}
			if name == "hash" {
				return encoding.hash(body)
			}
			if name == "spill" {
				return encoding.spill(body)
			}
			return encoding.writer(name, sig.Params().At(0), body)
		})
		if err != nil {
			return err
		}
	}
	return nil
}

func (key keyEncoding) field(expr ast.Expr, name string) bool {
	return hitSelector(key.pkg.TypesInfo, expr, key.recv, member(key.builder, name))
}

func (key keyEncoding) call(stmt ast.Stmt, method string, count int) *ast.CallExpr {
	expr, ok := stmt.(*ast.ExprStmt)
	if !ok {
		return nil
	}
	call, ok := expr.X.(*ast.CallExpr)
	if ok && len(call.Args) == count && key.field(call.Fun, method) {
		return call
	}
	return nil
}

func (key keyEncoding) argument(stmt ast.Stmt, method string) ast.Expr {
	if call := key.call(stmt, method, 1); call != nil {
		return call.Args[0]
	}
	return nil
}

func integerValue(info *types.Info, expr ast.Expr, number int64) bool {
	value := info.Types[expr].Value
	return value != nil && value.Kind() == constant.Int && constant.Compare(value, token.EQL, constant.MakeInt64(number))
}

func (key keyEncoding) writer(name string, param *types.Var, body []ast.Stmt) bool {
	info := key.pkg.TypesInfo
	switch name {
	case "writeInt", "writeSymbol":
		if len(body) != 1 {
			return false
		}
		value := conversionOperand(info, key.argument(body[0], "writeUint64"), types.Typ[types.Uint64])
		if name == "writeInt" {
			return refersTo(info, value, param)
		}
		call, ok := value.(*ast.CallExpr)
		return ok && len(call.Args) == 1 && key.imported(call, internal+"ast", "GetSymbolId") && refersTo(info, call.Args[0], param)
	case "writeType":
		owner := declaration(key.pkg.Types.Scope(), "Type")
		return owner != nil && len(body) == 1 &&
			hitSelector(info, conversionOperand(info, key.argument(body[0], "writeUint32"), types.Typ[types.Uint32]), param, member(owner, "id"))
	case "writeAlias":
		owner := declaration(key.pkg.Types.Scope(), "TypeAlias")
		if owner == nil || len(body) != 1 {
			return false
		}
		branch, ok := body[0].(*ast.IfStmt)
		if !ok || branch.Init != nil || len(branch.Body.List) != 3 {
			return false
		}
		present := branch.Body.List
		absent, ok := branch.Else.(*ast.BlockStmt)
		test, compare := branch.Cond.(*ast.BinaryExpr)
		return compare && test.Op == token.NEQ && refersTo(info, test.X, param) && info.Types[test.Y].IsNil() &&
			integerValue(info, key.argument(present[0], "writeByte"), 1) &&
			hitSelector(info, key.argument(present[1], "writeSymbol"), param, member(owner, "symbol")) &&
			hitSelector(info, key.argument(present[2], "writeTypes"), param, member(owner, "typeArguments")) &&
			ok && len(absent.List) == 1 && zeroInteger(info, key.argument(absent.List[0], "writeByte"))
	case "writeTypes":
		return key.list(param, body)
	case "reserve":
		return key.reserve(param, body)
	case "writeByte":
		return key.fixed(param, 1, body)
	case "writeUint32":
		return key.fixed(param, 4, body)
	case "writeUint64":
		return key.fixed(param, 8, body)
	}
	return false
}

func (key keyEncoding) list(param *types.Var, body []ast.Stmt) bool {
	info := key.pkg.TypesInfo
	if len(body) != 3 || !byteLength(info, key.argument(body[1], "writeInt"), param) {
		return false
	}
	total, ok := key.argument(body[0], "reserve").(*ast.BinaryExpr)
	if !ok || total.Op != token.ADD || !integerValue(info, total.X, 8) {
		return false
	}
	items, ok := total.Y.(*ast.BinaryExpr)
	if !ok || items.Op != token.MUL || !integerValue(info, items.X, 4) || !byteLength(info, items.Y, param) {
		return false
	}
	loop, ok := body[2].(*ast.RangeStmt)
	if !ok || loop.Tok != token.DEFINE || !refersTo(info, loop.X, param) || len(loop.Body.List) != 1 {
		return false
	}
	value, ok := loop.Value.(*ast.Ident)
	return ok && info.Defs[value] != nil && refersTo(info, key.argument(loop.Body.List[0], "writeType"), info.Defs[value])
}

func (key keyEncoding) imported(call *ast.CallExpr, path, name string) bool {
	dependency := key.pkg.Imports[path]
	selector, ok := call.Fun.(*ast.SelectorExpr)
	if !ok || dependency == nil || key.pkg.TypesInfo.Selections[selector] != nil {
		return false
	}
	fn := dependency.Types.Scope().Lookup(name)
	return fn != nil && typeutil.Callee(key.pkg.TypesInfo, call) == fn
}

func (key keyEncoding) length(expr ast.Expr) bool {
	call, ok := expr.(*ast.CallExpr)
	return ok && len(call.Args) == 1 && refersTo(key.pkg.TypesInfo, call.Fun, types.Universe.Lookup("len")) && key.field(call.Args[0], "inlineBuffer")
}

func (key keyEncoding) fixed(param *types.Var, width int64, body []ast.Stmt) bool {
	if len(body) != 3 {
		return false
	}
	guard, ok := body[0].(*ast.IfStmt)
	if !ok || guard.Init != nil || guard.Else != nil || len(guard.Body.List) != 1 || key.call(guard.Body.List[0], "spill", 0) == nil {
		return false
	}
	test, ok := guard.Cond.(*ast.BinaryExpr)
	if !ok || !key.length(test.Y) {
		return false
	}
	info := key.pkg.TypesInfo
	if width == 1 {
		index, value := assigned(body[1])
		slot, ok := index.(*ast.IndexExpr)
		increase, inc := body[2].(*ast.IncDecStmt)
		return test.Op == token.EQL && key.field(test.X, "inlineLength") &&
			ok && key.field(slot.X, "inlineBuffer") && key.field(slot.Index, "inlineLength") && refersTo(info, value, param) &&
			inc && increase.Tok == token.INC && key.field(increase.X, "inlineLength")
	}
	end, ok := test.X.(*ast.BinaryExpr)
	if test.Op != token.GTR || !ok || end.Op != token.ADD || !key.field(end.X, "inlineLength") || !integerValue(info, end.Y, width) {
		return false
	}
	increase, ok := body[2].(*ast.AssignStmt)
	if !ok || increase.Tok != token.ADD_ASSIGN || len(increase.Lhs) != 1 || len(increase.Rhs) != 1 ||
		!key.field(increase.Lhs[0], "inlineLength") || !integerValue(info, increase.Rhs[0], width) {
		return false
	}
	statement, ok := body[1].(*ast.ExprStmt)
	if !ok {
		return false
	}
	write, ok := statement.X.(*ast.CallExpr)
	if !ok || len(write.Args) != 2 || !refersTo(info, write.Args[1], param) {
		return false
	}
	destination, ok := write.Args[0].(*ast.SliceExpr)
	if !ok || !key.field(destination.X, "inlineBuffer") || !key.field(destination.Low, "inlineLength") || destination.High != nil || destination.Max != nil {
		return false
	}
	method, ok := write.Fun.(*ast.SelectorExpr)
	binary := key.pkg.Imports["encoding/binary"]
	if !ok || binary == nil {
		return false
	}
	order, ok := method.X.(*ast.SelectorExpr)
	function := "PutUint32"
	if width == 8 {
		function = "PutUint64"
	}
	if !ok || info.Uses[order.Sel] != binary.Types.Scope().Lookup("LittleEndian") {
		return false
	}
	selected, found := types.LookupSelection(info.TypeOf(order), false, binary.Types, function)
	return found && info.Uses[method.Sel] == selected.Obj()
}

func (key keyEncoding) reserve(size *types.Var, body []ast.Stmt) bool {
	if len(body) != 1 {
		return false
	}
	guard, ok := body[0].(*ast.IfStmt)
	if !ok || guard.Init != nil || guard.Else != nil || len(guard.Body.List) != 1 {
		return false
	}
	either, ok := guard.Cond.(*ast.BinaryExpr)
	if !ok || either.Op != token.LOR {
		return false
	}
	info := key.pkg.TypesInfo
	overflow, ok := either.X.(*ast.BinaryExpr)
	if !ok || overflow.Op != token.NEQ || !key.field(overflow.X, "overflowBuffer") || !info.Types[overflow.Y].IsNil() {
		return false
	}
	needed := func(expr ast.Expr) bool {
		add, ok := expr.(*ast.BinaryExpr)
		return ok && add.Op == token.ADD && key.field(add.X, "inlineLength") && refersTo(info, add.Y, size)
	}
	limit, test := either.Y.(*ast.BinaryExpr)
	target, value := assigned(guard.Body.List[0])
	grow, call := value.(*ast.CallExpr)
	return test && limit.Op == token.GTR && needed(limit.X) && key.length(limit.Y) &&
		key.field(target, "overflowBuffer") && call && key.imported(grow, "slices", "Grow") &&
		len(grow.Args) == 2 && key.field(grow.Args[0], "overflowBuffer") && needed(grow.Args[1])
}

func (key keyEncoding) stream(expr ast.Expr, overflow bool) bool {
	if overflow {
		join, ok := expr.(*ast.CallExpr)
		if !ok || !refersTo(key.pkg.TypesInfo, join.Fun, types.Universe.Lookup("append")) || !join.Ellipsis.IsValid() ||
			len(join.Args) != 2 || !key.field(join.Args[0], "overflowBuffer") {
			return false
		}
		expr = join.Args[1]
	}
	part, ok := expr.(*ast.SliceExpr)
	return ok && key.field(part.X, "inlineBuffer") && part.Low == nil && key.field(part.High, "inlineLength") && part.Max == nil
}

func (key keyEncoding) spill(body []ast.Stmt) bool {
	if len(body) != 2 {
		return false
	}
	buffer, value := assigned(body[0])
	length, reset := assigned(body[1])
	return key.field(buffer, "overflowBuffer") && key.stream(value, true) && key.field(length, "inlineLength") && zeroInteger(key.pkg.TypesInfo, reset)
}

func (key keyEncoding) hash(body []ast.Stmt) bool {
	if len(body) != 2 || !key.field(missOperand(key.pkg.TypesInfo, body[0], true), "overflowBuffer") {
		return false
	}
	guard, ok := body[0].(*ast.IfStmt)
	cache := declaration(key.pkg.Types.Scope(), "CacheHashKey")
	if !ok || len(guard.Body.List) != 1 || cache == nil {
		return false
	}
	result := func(stmt ast.Stmt, overflow bool) bool {
		call, ok := conversionOperand(key.pkg.TypesInfo, hitResult(stmt), cache).(*ast.CallExpr)
		return ok && key.imported(call, "github.com/zeebo/xxh3", "Hash128") && len(call.Args) == 1 && key.stream(call.Args[0], overflow)
	}
	return result(guard.Body.List[0], false) && result(body[1], true)
}
