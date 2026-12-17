package usage

import (
	"go/ast"
	"iter"
	"testing"

	"golang.org/x/tools/go/packages"
)

const internal = "github.com/microsoft/TypeScript/tsc/internal/"

func withParents(root ast.Node) iter.Seq2[ast.Node, []ast.Node] {
	return func(yield func(ast.Node, []ast.Node) bool) {
		active := true
		ast.PreorderStack(root, nil, func(node ast.Node, parents []ast.Node) bool {
			active = active && yield(node, parents)
			return active
		})
	}
}

func inspect(t *testing.T, config packages.Config, entry string) error {
	t.Helper()
	loaded, err := packages.Load(&config, entry)
	if err != nil {
		t.Fatal(err)
	}
	if len(loaded) != 1 {
		t.Fatalf("expected one compiler entry, got %d", len(loaded))
	}
	owners := make(map[string]*packages.Package)
	packages.Visit(loaded, func(pkg *packages.Package) bool {
		if len(pkg.Errors) != 0 {
			t.Fatal(pkg.Errors[0])
		}
		owners[pkg.PkgPath] = pkg
		return true
	}, nil)
	for _, name := range []string{"ast", "binder", "checker", "core", "scanner", "stringutil", "vfs/internal", "vfs/osvfs"} {
		if pkg := owners[internal+name]; pkg == nil || len(pkg.Syntax) == 0 {
			t.Fatalf("missing source for %s%s", internal, name)
		}
	}
	if err := checkScanner(owners[internal+"scanner"], owners[internal+"stringutil"]); err != nil {
		return err
	}
	nodes, core := owners[internal+"ast"], owners[internal+"core"]
	if err := checkLinkGeometry(core, nodes, owners[internal+"checker"]); err != nil {
		return err
	}
	if err := checkLinkOperations(core); err != nil {
		return err
	}
	if err := checkCacheHits(nodes, owners[internal+"checker"]); err != nil {
		return err
	}
	if err := checkKeyEncoding(owners[internal+"checker"]); err != nil {
		return err
	}
	if err := checkDeclarationSlices(core); err != nil {
		return err
	}
	if err := checkStorage(nodes, core, owners[internal+"binder"]); err != nil {
		return err
	}
	if err := checkStorageUses(nodes, core, owners); err != nil {
		return err
	}
	return checkPhysicalReader(owners[internal+"vfs/osvfs"], owners[internal+"vfs/internal"])
}
