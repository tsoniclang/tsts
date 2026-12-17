package usage

import (
	"encoding/json"
	"flag"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"golang.org/x/tools/go/packages"
)

var source = flag.String("source", "", "sealed TS-Go module")
var profile = flag.String("profile", "", "GoToTS project selection")

func sourceConfig(t *testing.T) (packages.Config, string) {
	t.Helper()
	data, err := os.ReadFile(*profile)
	if err != nil {
		t.Fatal(err)
	}
	var selection struct {
		Source struct{ Package string }
		Go     struct {
			GOOS, GOARCH string
			Cgo          bool
			Tags         []string
		}
	}
	if err := json.Unmarshal(data, &selection); err != nil {
		t.Fatal(err)
	}
	target := selection.Go
	if selection.Source.Package == "" || target.GOOS == "" || target.GOARCH == "" || !filepath.IsAbs(*source) {
		t.Fatal("missing selected compiler build")
	}
	cgo := "CGO_ENABLED=0"
	if target.Cgo {
		cgo = "CGO_ENABLED=1"
	}
	return packages.Config{
		Dir:        *source,
		Mode:       packages.LoadAllSyntax,
		Env:        append(os.Environ(), "GOOS="+target.GOOS, "GOARCH="+target.GOARCH, cgo),
		BuildFlags: []string{"-tags=" + strings.Join(target.Tags, ",")},
	}, selection.Source.Package
}

func TestCompilerUses(t *testing.T) {
	config, entry := sourceConfig(t)
	if err := inspect(t, config, entry); err != nil {
		t.Fatal(err)
	}
}

func TestChangedUses(t *testing.T) {
	for _, change := range []struct {
		name, file, before, after, want string
	}{
		{"lexical letter policy", "stringutil/util.go", "return ch >= 'A' && ch <= 'Z' || ch >= 'a' && ch <= 'z'", "return ch >= 'A' && ch <= 'Z' || ch >= 'a' && ch <= 'y'", "IsASCIILetter"},
		{"lexical letter effect", "stringutil/util.go", "func IsASCIILetter(ch rune) bool {", "func IsASCIILetter(ch rune) bool { println(ch)", "IsASCIILetter"},
		{"lexical letter equivalent", "stringutil/util.go", "return ch >= 'A' && ch <= 'Z' || ch >= 'a' && ch <= 'z'", "return ch >= 'a' && ch <= 'z' || (ch >= 'A' && ch <= 'Z')", ""},
		{"lexical identifier extension", "scanner/scanner.go", "table[b] = b >= 'a'", "table[b] = b == '+' || b >= 'a'", "isASCIIIdentifierPart"},
		{"lexical identifier moved", "scanner/scanner.go", "table[b] = b >= 'a'", "table[b^1] = b >= 'a'", "isASCIIIdentifierPart"},
		{"lexical identifier index", "scanner/scanner.go", "return isASCIIIdentifierPart[b]", "return isASCIIIdentifierPart[b^1]", "isASCIIIdentifierPart"},
		{"lexical identifier index equivalent", "scanner/scanner.go", "func(b byte) bool {\n\t\t\treturn isASCIIIdentifierPart[b]", "func(next byte) bool {\n\t\t\treturn isASCIIIdentifierPart[next]", ""},
		{"lexical identifier alias", "scanner/scanner.go", "", "var exposeLetters = &isASCIIIdentifierPart", "isASCIIIdentifierPart"},
		{"lexical identifier write", "scanner/scanner.go", "", "func init() { isASCIIIdentifierPart['+'] = true }", "isASCIIIdentifierPart"},
		{"lexical identifier local namesake", "scanner/scanner.go", "", "func ownBytes() { var isASCIIIdentifierPart [256]bool; isASCIIIdentifierPart['+'] = true }", ""},
		{"lexical different JSDoc terminator", "scanner/scanner.go", "ch == '}' || ch == '*'", "ch == '}' || ch == '*' || ch == '-'", "hasJSDocTag"},
		{"lexical JSDoc skips prefix", "scanner/scanner.go", "if !strings.HasPrefix(text, tag)", "if !strings.HasSuffix(text, tag)", "hasJSDocTag"},
		{"lexical JSDoc prefix alias", "scanner/scanner.go", "if !strings.HasPrefix(text, tag)", "if strings := struct{ HasPrefix func(string, string) bool }{strings.HasSuffix}; !strings.HasPrefix(text, tag)", "hasJSDocTag"},
		{"lexical JSDoc length", "scanner/scanner.go", "if len(text) == len(tag)", "if len(text) >= len(tag)", "hasJSDocTag"},
		{"lexical JSDoc next byte", "scanner/scanner.go", "ch := text[len(tag)]", "ch := text[len(tag)-1]", "hasJSDocTag"},
		{"lexical JSDoc combined terminators", "scanner/scanner.go", "ch == '}' || ch == '*'", "(ch == '*' || ch == '}')", ""},
		{"lexical byte sentinel", "scanner/scanner.go", "return rune(s.text[s.pos])\n\t}\n\treturn -1", "return rune(s.text[s.pos])\n\t}\n\treturn 0", "Scanner.char"},
		{"lexical cursor end", "scanner/scanner.go", "text := s.text[s.pos:s.end]\n\ti := 0", "text := s.text[s.pos:]\n\ti := 0", "Scanner.scanASCIIWhile"},
		{"lexical cursor predicate", "scanner/scanner.go", "b >= utf8.RuneSelf || !pred(b)", "b >= utf8.RuneSelf || !pred(b+1)", "Scanner.scanASCIIWhile"},
		{"lexical cursor side effect", "scanner/scanner.go", "func (s *Scanner) scanASCIIWhile(pred func(byte) bool) {", "func (s *Scanner) scanASCIIWhile(pred func(byte) bool) { defer println(s.pos)", "Scanner.scanASCIIWhile"},
		{"direct factory in parentheses", "vfs/osvfs/os.go", "os.DirFS", "(os.DirFS)", ""},
		{"same spelling elsewhere", "vfs/osvfs/os.go", "", "func example() { osFS := 0; _ = osFS }", ""},
		{"second owner", "vfs/osvfs/os.go", "", "func other() vfs.FS { return &osFS{} }", "osFS used"},
		{"replace singleton", "vfs/osvfs/os.go", "", "func replace() { osVFS = nil }", "osVFS used"},
		{"alias receiver", "vfs/osvfs/os.go", "", "func (root *osFS) leak() *internal.Common { return &root.common }", "receiver or root"},
		{"different factory", "vfs/osvfs/os.go", "os.DirFS", "nil", "resolve directly"},
		{"write root", "vfs/internal/internal.go", "", "func (root *Common) change() { root.RootFor = nil }", "receiver or root"},
		{"root mismatch", "vfs/internal/internal.go", "vfs.RootFor(root.AsString())", "vfs.RootFor(rest)", "reported root"},
		{"different read path", "vfs/internal/internal.go", "fs.ReadFile(fsys, rest)", "fs.ReadFile(fsys, rest+\".bak\")", "Common.ReadFile must read"},
		{"physical substituted path", "vfs/internal/internal.go", "vfs.RootAndPath(path.AsPath())\n\tif fsys == nil {\n\t\treturn \"\", false", "vfs.RootAndPath(\"\")\n\tif fsys == nil {\n\t\treturn \"\", false", "Common.ReadFile must read"},
		{"physical failed read", "vfs/internal/internal.go", "fs.ReadFile(fsys, rest)\n\tif err != nil", "fs.ReadFile(fsys, rest)\n\tif err == nil", "Common.ReadFile must read"},
		{"physical empty failure", "vfs/internal/internal.go", "if len(b) == 0 {\n\t\treturn \"\", true", "if len(b) == 0 {\n\t\treturn \"\", false", "Common.ReadFile must read"},
		{"physical truncated bytes", "vfs/internal/internal.go", "unsafe.String(&b[0], len(b))", "unsafe.String(&b[0], len(b)-1)", "Common.ReadFile must read"},
		{"physical changed decode", "vfs/internal/internal.go", "return decodeBytes(s)", "return decodeBytes(s+\"\\n\")", "Common.ReadFile must read"},
		{"physical deferred observer", "vfs/internal/internal.go", "return decodeBytes(s)", "defer println(len(s)); return decodeBytes(s)", "Common.ReadFile must read"},
		{"physical equivalent local", "vfs/internal/internal.go", "s := unsafe.String(&b[0], len(b))\n\n\treturn decodeBytes(s)", "text := unsafe.String(&b[0], len(b))\n\n\treturn decodeBytes(text)", ""},
		{"deferred root mutation", "vfs/internal/internal.go", "return vfs.RootFor", "defer func(){ root = \"\" }(); return vfs.RootFor", "deferred operation"},
		{"private index exposed", "ast/symbol.go", "", "func (table *SymbolMap) probes() []int32 { return table.index }", "unexpected SymbolMap.index"},
		{"indirect observer", "ast/symbol.go", "", "var rebuild = (*SymbolMap).buildIndex", "unexpected SymbolMap.buildIndex"},
		{"key wrong slot", "ast/symbol.go", "return m.entries[i].Name()", "return m.entries[0].Name()", "SymbolMap.KeyAt"},
		{"key rewritten", "ast/symbol.go", "return m.entries[i].Name()", "return strings.ToUpper(m.entries[i].Name())", "SymbolMap.KeyAt"},
		{"key lookup observer", "ast/symbol.go", "return m.entries[i].Name()", "println(i); return m.entries[i].Name()", "SymbolMap.KeyAt"},
		{"key name override", "ast/symbol.go", "return s.data.name }", "if s.flags == SymbolFlagsNameProxy { return \"\" }; return s.data.name }", "Symbol.Name"},
		{"key name observer", "ast/symbol.go", "return s.data.name }", "defer println(s.flags); return s.data.name }", "Symbol.Name"},
		{"key proxy inverted", "ast/symbol.go", "if key == symbol.Name()", "if key != symbol.Name()", "makeEntry"},
		{"key proxy dropped", "ast/symbol.go", "proxy.data.parent = symbol\n\treturn proxy", "proxy.data.parent = symbol\n\treturn symbol", "makeEntry"},
		{"key proxy shared", "ast/symbol.go", "func NewSymbol() *Symbol {\n\treturn (&SymbolWithData{}).Initialize()", "var shared = (&SymbolWithData{}).Initialize()\nfunc NewSymbol() *Symbol {\n\treturn shared", "NewSymbol"},
		{"key proxy aliased", "ast/symbol.go", "func (sd *SymbolWithData) Initialize() *Symbol {\n\tsd.s.data = &sd.d", "var sharedData = new(symbolData)\nfunc (sd *SymbolWithData) Initialize() *Symbol {\n\tsd.s.data = sharedData", "SymbolWithData.Initialize"},
		{"key proxy symmetric", "ast/symbol.go", "if key == symbol.Name()", "if symbol.Name() == key", ""},
		{"key renamed index", "ast/symbol.go", "KeyAt(i int) string {\n\treturn m.entries[i].Name()", "KeyAt(slot int) string {\n\treturn m.entries[slot].Name()", ""},
		{"renamed published entry", "binder/binder.go", "", "func rename(table ast.SymbolTable) { table.SymbolAt(0).SetName(\"new\") }", "SetName outside"},
		{"indirect rename", "binder/binder.go", "", "var rename = (*ast.Symbol).SetName", "SetName outside"},
		{"writer interface", "binder/binder.go", "", "type renamer interface { SetName(string) }", "indirect symbol writer"},
		{"constructor with publication", "binder/binder.go", "result.SetName(name)", "ast.NewSymbolTable().Set(name, result); result.SetName(name)", "SetName outside"},
		{"different symbol data", "checker/checker.go", "", "func alias(target, other *ast.Symbol) { target.SetSymbolData(other) }", "SetSymbolData outside"},
		{"copied table", "binder/binder.go", "", "func copyTable(input ast.SymbolTable) ast.SymbolTable { table := *input; return &table }", "SymbolMap used by value"},
		{"implicit table copy", "binder/binder.go", "", "func copyLocal(key string, value *ast.Symbol) ast.SymbolTable { var original ast.SymbolMap; original.Set(key, value); copy := original; copy.Clear(); return &original }", "SymbolMap used by value"},
		{"addressed fresh table", "binder/binder.go", "", "func fresh() ast.SymbolTable { return &ast.SymbolMap{} }", ""},
		{"copied table owner", "binder/binder.go", "", "func copyOwner(key string, value *ast.Symbol) int { var original struct{ ast.SymbolMap }; original.Set(key, value); other := original; other.Clear(); return original.Len() }", "copies SymbolMap storage"},
		{"entry replacement in reader", "ast/symbol.go", "return len(m.entries)", "if len(m.entries) >= 2 { m.entries[0] = m.entries[1] }; return len(m.entries)", "unexpected SymbolMap.entries"},
		{"write through captured entries", "ast/symbol.go", "if !yield(m.KeyAt(i), m.SymbolAt(i))", "clear(entries); if !yield(m.KeyAt(i), m.SymbolAt(i))", "unexpected SymbolMap.entries"},
		{"name mutation in observer", "ast/symbol.go", "return s.data.name }", "s.data.name = \"overwritten\"; return s.data.name }", "unexpected symbolData.name"},
		{"renamed proxy target", "ast/symbol.go", "proxy.data.name = key", "symbol.data.name = key; proxy.data.name = key", "unexpected symbolData.name"},
		{"setter exposes name", "ast/symbol.go", "s.data.name = value", "save := &s.data.name; *save = value", "unexpected symbolData.name"},
		{"raw data reassignment", "ast/symbol.go", "", "func alias(dst, src *Symbol) { dst.data = src.data }", "symbol data escapes"},
		{"raw replacement", "binder/binder.go", "", "func overwrite(dst, src *ast.Symbol) { *dst = *src }", "Symbol used by value"},
		{"direct name change", "ast/symbol.go", "", "func overwrite(s *Symbol) { s.data.name = \"next\" }", "unexpected symbolData.name"},
		{"independent set name", "binder/binder.go", "", "type otherWriter struct{}; func (otherWriter) SetName(string) {}; func write(o otherWriter) { o.SetName(\"ok\") }", ""},
		{"entries escape", "ast/symbol.go", "", "func (table *SymbolMap) expose() []*Symbol { return table.entries }", "unexpected SymbolMap.entries"},
		{"singleton widened request", "core/arena.go", "slice := a.NewSlice(1)", "slice := a.NewSlice(2)", "Arena.NewSlice1"},
		{"singleton replacement value", "core/arena.go", "slice[0] = t", "slice[0] = *new(T)", "Arena.NewSlice1"},
		{"singleton extra observer", "core/arena.go", "slice[0] = t", "slice[0] = t; println(len(slice))", "Arena.NewSlice1"},
		{"singleton exposed capacity", "core/arena.go", "a.data[len(a.data):newLen:newLen]", "a.data[len(a.data):newLen]", "Arena.NewSlice"},
		{"singleton reused slot", "core/arena.go", "a.data = a.data[:newLen]", "a.data = a.data[:newLen-1]", "Arena.NewSlice"},
		{"singleton wrong start", "core/arena.go", "a.data[len(a.data):newLen:newLen]", "a.data[0:newLen:newLen]", "Arena.NewSlice"},
		{"singleton wrong growth", "core/arena.go", "len(a.data)+size > cap(a.data)", "len(a.data)+size > cap(a.data)+1", "Arena.NewSlice"},
		{"singleton recycles chunk", "core/arena.go", "a.data = slices.Grow[[]T](nil, nextSize)\n\t}\n\tnewLen", "a.data = slices.Grow(a.data[:0], nextSize)\n\t}\n\tnewLen", "Arena.NewSlice"},
		{"singleton standalone extra capacity", "core/arena.go", "return make([]T, size)", "return make([]T, size, size+1)", "Arena.NewSlice"},
		{"singleton harmless local", "core/arena.go", "slice := a.NewSlice(1)\n\tslice[0] = t\n\treturn slice", "one := a.NewSlice(1)\n\tone[0] = t\n\treturn one", ""},
		{"singleton different chunk tuning", "core/arena.go", "size*2, 256, maxSize", "size*2, 128, maxSize", ""},
		{"singleton chunk notification", "core/arena.go", "return size\n}", "println(size); return size\n}", "nextArenaSize"},
		{"singleton chunk publication", "core/arena.go", "return size\n}", "published = size; return size\n}\nvar published int", "nextArenaSize"},
		{"singleton zero chunk", "core/arena.go", "size*2, 256, maxSize", "size*2, 0, maxSize", "nextArenaSize"},
		{"singleton unguarded division", "core/arena.go", "512/max(int(unsafe.Sizeof(*new(T))), 1)", "512/int(unsafe.Sizeof(*new(T)))", "nextArenaSize"},
		{"singleton hidden chunk effects", "core/arena.go", "size*2, 256, maxSize", "size*2, func() int { println(size); return 256 }(), maxSize", "nextArenaSize"},
		{"new arena consumer", "core/arena.go", "", "func (a *Arena[T]) expose() []T { return a.data }", "unexpected Arena.data"},
		{"copied live arena", "core/arena.go", "", "func copied() bool { var a Arena[int]; a.New(); other := a; return a.New() == other.New() }", "copies arena storage"},
		{"copied arena owner", "core/arena.go", "", "func copied() bool { var a struct{ pool Arena[int] }; a.pool.New(); other := a; return a.pool.New() == other.pool.New() }", "copies arena storage"},
		{"copied arena receiver", "core/arena.go", "", "func (a Arena[T]) allocate() *T { return a.New() }; func alloc(a *Arena[int]) *int { return a.allocate() }", "copies arena storage"},
		{"array of arenas", "core/arena.go", "", "func copied(source *[2]Arena[int]) [2]Arena[int] { return *source }", "copies arena storage"},
		{"arena pointer alias", "core/arena.go", "", "func alias() bool { var a Arena[int]; a.New(); other := &a; return a.New() == other.New() }", ""},
		{"generic arena copy", "core/arena.go", "", "func clone[T any](src *T) *T { dst := *src; return &dst }; func indirect() bool { var a Arena[int]; a.New(); other := clone(&a); return a.New() == other.New() }", "arena storage"},
		{"generic arena forward", "core/arena.go", "", "func clone[T any](src *T) *T { dst := *src; return &dst }; func pass[T any](src *T) *T { return clone(src) }; func indirect(a *Arena[int]) *Arena[int] { return pass(a) }", "arena storage"},
		{"generic arena pointer alias", "core/arena.go", "", "func alias[T any](src *T) *T { return src }; func borrow(a *Arena[int]) *Arena[int] { return alias(a) }", ""},
		{"generic boxed arena", "core/arena.go", "", "type box[T any] struct{ ptr *T }; func (b box[T]) clone() *T { dst := *b.ptr; return &dst }; func duplicate(src *Arena[int]) *Arena[int] { return box[Arena[int]]{src}.clone() }", "arena storage"},
		{"generic symbol copy", "ast/symbol.go", "", "func duplicate[T any](src *T) *T { dst := *src; return &dst }; func cloned(src *Symbol) *Symbol { return duplicate(src) }", "Symbol storage"},
		{"append arena copy", "core/arena.go", "", "func copied(src []Arena[int]) []Arena[int] { return append([]Arena[int]{}, src...) }", "arena storage"},
		{"slice pointer copy", "core/arena.go", "", "func pointers(src []*Arena[int]) []*Arena[int] { dst := make([]*Arena[int],len(src)); copy(dst,src); return append(dst, src...) }", ""},
		{"slice arena copy", "core/arena.go", "", "func copied() bool { collection := make([]Arena[int], 2); collection[0].New(); copy(collection[1:], collection); return collection[0].New() == collection[1].New() }", "arena storage"},
		{"range arena copy", "core/arena.go", "", "func copied(src *[2]Arena[int]) bool { for idx, a := range src { return a.New() == src[idx].New() }; return false }", "arena storage"},
		{"nonfresh node factory", "ast/ast.go", "func NewNodeFactory(hooks NodeFactoryHooks) *NodeFactory {\n\treturn &NodeFactory{hooks: hooks}", "var sharedFactory = new(NodeFactory)\nfunc NewNodeFactory(hooks NodeFactoryHooks) *NodeFactory { return sharedFactory", "factory must return a fresh literal"},
		{"new paged allocator consumer", "core/linkstore.go", "", "func (s *PagedLinkStore[V]) alloc() *V { return s.arena.New() }", "unexpected PagedLinkStore.arena"},
		{"new binder consumer", "binder/binder.go", "", "func (b *Binder) chunks() { b.singleDeclarationsArena.New() }", "unexpected Binder.singleDeclarationsArena"},
		{"new link allocator consumer", "core/linkstore.go", "", "func (s *LinkStore[K,V]) alloc() *V { return s.arena.New() }", "unexpected LinkStore.arena"},
		{"new page range", "checker/links.go", "0x100_0000", "0x200_0000", "maxPageLinkCount"},
		{"link sparse observer", "core/linkstore.go", "return s.entries[key]", "println(key); return s.entries[key]", "LinkStore.TryGet"},
		{"link changed page number", "core/linkstore.go", "pageIndex := key >> LinkPageShift\n\tif int(pageIndex) >=", "pageIndex := (key+1) >> LinkPageShift\n\tif int(pageIndex) >=", "PagedLinkStore.Get"},
		{"link changed growth", "core/linkstore.go", "int(pageIndex)-len(s.pages)+1", "int(pageIndex)-len(s.pages)+2", "PagedLinkStore.Get"},
		{"link changed publication", "core/linkstore.go", "s.pages[pageIndex] = page", "s.pages[0] = page", "PagedLinkStore.Get"},
		{"link changed allocation", "core/linkstore.go", "link = s.arena.New()", "link = new(V)", "PagedLinkStore.Get"},
		{"link changed growth operation", "core/linkstore.go", "slices.Grow(s.pages, int(pageIndex)-len(s.pages)+1)", "slices.Grow(slices.Clip(s.pages), int(pageIndex)-len(s.pages)+1)", "PagedLinkStore.Get"},
		{"link changed page allocation", "core/linkstore.go", "new([LinkPageSize]*V)", "new([LinkPageSize]*V{new(V)})", "PagedLinkStore.Get"},
		{"link changed hit slot", "core/linkstore.go", "return page[key&LinkPageMask]", "return page[(key+1)&LinkPageMask]", "PagedLinkStore.TryGet"},
		{"link changed miss", "core/linkstore.go", "return nil\n}", "return new(V)\n}", "PagedLinkStore.TryGet"},
		{"link renamed page", "core/linkstore.go", "if page := s.pages[pageIndex]; page != nil {\n\t\t\treturn page[key&LinkPageMask]", "if part := s.pages[pageIndex]; part != nil {\n\t\t\treturn part[key&LinkPageMask]", ""},
		{"link unrelated observer", "core/linkstore.go", "return s.TryGet(key) != nil", "println(key); return s.TryGet(key) != nil", ""},
		{"projection header effect", "checker/types.go", "return &t.Type }", "println(t); return &t.Type }", "TypeBase.AsType"},
		{"projection copied header", "checker/types.go", "return &t.Type }", "copy := t.Type; return &copy }", "TypeBase.AsType"},
		{"projection hidden method", "checker/types.go", "", "func (t *StructuredType) AsType() *Type { return nil }", "TypeBase.AsType"},
		{"projection shadowed header", "checker/types.go", "type StructuredType struct {", "type StructuredType struct {\n\tTypeBase", "TypeBase.AsType"},
		{"projection hidden flags", "checker/types.go", "type StructuredType struct {\n\tConstrainedType", "type StructuredType struct {\n\tConstrainedType\n\tobjectFlags ObjectFlags", "Type.objectFlags"},
		{"projection extra tail field", "checker/types.go", "type ObjectType struct {\n\tStructuredType", "type ObjectType struct {\n\tStructuredType\n\tafter int", ""},
		{"packing type word", "checker/checker.go", "b.writeUint32(uint32(t.id))", "b.writeUint32(uint32(t.id) ^ 1)", "keyBuilder.writeType"},
		{"packing changed symbol", "checker/checker.go", "b.writeUint64(uint64(ast.GetSymbolId(s)))", "b.writeUint64(uint64(ast.GetSymbolId(s)) + 1)", "keyBuilder.writeSymbol"},
		{"packing narrower count", "checker/checker.go", "b.writeUint64(uint64(value))", "b.writeUint32(uint32(value))", "keyBuilder.writeInt"},
		{"packing order", "checker/checker.go", "b.writeSymbol(alias.symbol)\n\t\tb.writeTypes(alias.typeArguments)", "b.writeTypes(alias.typeArguments); b.writeSymbol(alias.symbol)", "keyBuilder.writeAlias"},
		{"packing list element", "checker/checker.go", "for _, t := range types {\n\t\tb.writeType(t)", "for _, t := range types {\n\t\tb.writeType(t); b.writeType(t)", "keyBuilder.writeTypes"},
		{"packing little endian", "checker/checker.go", "binary.LittleEndian.PutUint32(b.inlineBuffer", "binary.BigEndian.PutUint32(b.inlineBuffer", "keyBuilder.writeUint32"},
		{"packing partial word", "checker/checker.go", "b.inlineLength += 8", "b.inlineLength += 7", "keyBuilder.writeUint64"},
		{"packing byte side effect", "checker/checker.go", "b.inlineBuffer[b.inlineLength] = c", "b.inlineBuffer[b.inlineLength] = c; if c == 33 { println(c) }", "keyBuilder.writeByte"},
		{"packing spill", "checker/checker.go", "b.inlineLength = 0", "b.inlineLength = 1", "keyBuilder.spill"},
		{"packing reserve", "checker/checker.go", "slices.Grow(b.overflowBuffer, b.inlineLength+size)", "slices.Grow(b.overflowBuffer, b.inlineLength+size); b.inlineLength++", "keyBuilder.reserve"},
		{"packing hash prefix", "checker/checker.go", "xxh3.Hash128(b.inlineBuffer[:b.inlineLength])", "xxh3.Hash128(b.inlineBuffer[1:b.inlineLength])", "keyBuilder.hash"},
		{"packing equivalent parameter", "checker/checker.go", "writeType(t *Type) {\n\tb.writeUint32(uint32(t.id))", "writeType(current *Type) {\n\tb.writeUint32(uint32(current.id))", ""},
		{"packing unrelated string", "checker/checker.go", "func (b *keyBuilder) writeString(s string) {", "func (b *keyBuilder) writeString(s string) {\n\tprintln(s)", ""},
		{"projection changed range", "checker/types.go", "t.kind >= typeKindTypeReference && t.kind <= typeKindTuple", "t.kind >= typeKindTypeReference && t.kind < typeKindTuple", "Type.AsTypeReference"},
		{"projection changed conversion", "checker/types.go", "return (*TypeReference)(unsafe.Pointer(t))", "return (*TypeReference)(unsafe.Add(unsafe.Pointer(t), 1))", "Type.AsTypeReference"},
		{"projection changed hit", "checker/types.go", "return (*TypeReference)(unsafe.Pointer(t))", "println(t); return (*TypeReference)(unsafe.Pointer(t))", "Type.AsTypeReference"},
		{"projection base unrelated", "checker/types.go", "AsTypeReference() *TypeReference                     { return nil }", "AsTypeReference() *TypeReference                     { println(t); return nil }", ""},
		{"node hit now counts", "ast/utilities.go", "GetNodeId(node *Node) NodeId {\n\tid := node.id.Load()\n\tif id == 0 {\n\t\tif a.nextId", "GetNodeId(node *Node) NodeId {\n\tid := node.id.Load()\n\ta.nextId++\n\tif id == 0 {\n\t\tif a.nextId", "NodeIdGenerator.GetNodeId"},
		{"symbol hit remapped", "ast/utilities.go", "return SymbolId(id)\n}\n\nfunc GetSymbolTable", "return SymbolId(id + 1)\n}\n\nfunc GetSymbolTable", "SymbolIdGenerator.GetSymbolId"},
		{"symbol hit else branch", "ast/utilities.go", "}\n\treturn SymbolId(id)\n}\n\nfunc GetSymbolTable", "} else { a.nextId++ }\n\treturn SymbolId(id)\n}\n\nfunc GetSymbolTable", "SymbolIdGenerator.GetSymbolId"},
		{"symbol miss only", "ast/utilities.go", "a.nextId = nextSymbolBlockId", "a.nextId++\n\t\t\ta.nextId = nextSymbolBlockId", ""},
		{"property hit now notifies", "checker/types.go", "member := t.properties[index]", "member := t.properties[index]; defer func() { println(index) }()", "StructuredType.getPropertyAt"},
		{"property hit different slot", "checker/types.go", "member := t.properties[index]", "member := t.properties[index+1]", "StructuredType.getPropertyAt"},
		{"property guard effect", "checker/types.go", "member := t.properties[index]\n\tif member == nil {", "member := t.properties[index]\n\tif println(index); member == nil {", "StructuredType.getPropertyAt"},
		{"property miss only", "checker/types.go", "member := t.properties[index]\n\tif member == nil {", "member := t.properties[index]\n\tif member == nil {\n\t\tprintln(index)", ""},
	} {
		t.Run(change.name, func(t *testing.T) {
			config, entry := sourceConfig(t)
			path := filepath.Join(*source, "internal", change.file)
			original, err := os.ReadFile(path)
			if err != nil {
				t.Fatal(err)
			}
			altered := string(original)
			if change.before == "" {
				altered += "\n" + change.after + "\n"
			} else {
				if strings.Count(altered, change.before) != 1 {
					t.Fatalf("fixture requires one %q", change.before)
				}
				altered = strings.Replace(altered, change.before, change.after, 1)
			}
			config.Overlay = map[string][]byte{path: []byte(altered)}
			err = inspect(t, config, entry)
			if change.want == "" && err != nil || change.want != "" && (err == nil || !strings.Contains(err.Error(), change.want)) {
				t.Fatalf("expected %q, got %v", change.want, err)
			}
		})
	}
}
