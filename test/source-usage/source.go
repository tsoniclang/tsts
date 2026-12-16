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

func inspect(t *testing.T, config packages.Config) error {
	t.Helper()
	selected := []string{"ast", "checker", "core", "vfs/internal", "vfs/osvfs"}
	patterns := make([]string, len(selected))
	for index, name := range selected {
		patterns[index] = internal + name
	}
	loaded, err := packages.Load(&config, patterns...)
	if err != nil {
		t.Fatal(err)
	}
	owners := make(map[string]*packages.Package)
	for _, pkg := range loaded {
		if len(pkg.Errors) != 0 {
			t.Fatal(pkg.Errors[0])
		}
		owners[pkg.PkgPath] = pkg
	}
	for _, path := range patterns {
		if owners[path] == nil || len(owners[path].Syntax) == 0 {
			t.Fatalf("missing source for %s", path)
		}
	}
	nodes := owners[internal+"ast"]
	if err := checkLinkGeometry(owners[internal+"core"], nodes, owners[internal+"checker"]); err != nil {
		return err
	}
	if err := checkIndexConsumers(nodes); err != nil {
		return err
	}
	return checkPhysicalReader(owners[internal+"vfs/osvfs"], owners[internal+"vfs/internal"])
}
