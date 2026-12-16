package main

import (
	"encoding/json"
	"fmt"
	"maps"
	"os"
	"slices"
	"strings"

	"github.com/microsoft/TypeScript/tsc/internal/ast"
	"github.com/microsoft/TypeScript/tsc/internal/binder"
	"github.com/microsoft/TypeScript/tsc/internal/scanner"
)

type wordCase struct {
	Text []byte
	Kind int
}

type tagCase struct {
	Text   []byte
	Before int
	After  int
}

type importCase struct {
	Text  []byte
	Start int
	Index int
	Size  int
}

func panicText(run func()) (text string) {
	defer func() {
		if failure := recover(); failure != nil {
			text = strings.TrimPrefix(fmt.Sprint(failure), "runtime error: ")
		}
	}()
	run()
	return ""
}

func main() {
	var trace struct {
		Words        []wordCase
		Tags         []tagCase
		Imports      []importCase
		Declarations []int
		ScannerNil   string
		BinderNil    string
	}
	for _, word := range slices.Sorted(maps.Keys(scanner.TSTSKeywords)) {
		for _, text := range []string{word, word[:1], strings.ToUpper(word), word + "s", word + "\x00", "\xff" + word} {
			trace.Words = append(trace.Words, wordCase{[]byte(text), int(scanner.TSTSLookup(text))})
		}
		if len(word) > 3 {
			collision := word[:2] + "\xff" + word[3:]
			trace.Words = append(trace.Words, wordCase{[]byte(collision), int(scanner.TSTSLookup(collision))})
		}
	}
	for _, name := range []string{"see", "deprecated", "link", "linkcode", "linkplain", "linkplain", "See"} {
		for _, tail := range []string{"", " ", "\t", "\r", "\n", "*", "}", "\v", "\f", "@see", "\x00", "s", "\xff"} {
			text := "\xff@@bad @" + name + tail
			for _, before := range []ast.TokenFlags{ast.TokenFlagsPrecedingLineBreak, ast.TokenFlagsPrecedingJSDocWithDeprecated, ast.TokenFlagsPrecedingJSDocWithSeeOrLink} {
				after := scanner.TSTSFlags(text, before)
				trace.Tags = append(trace.Tags, tagCase{[]byte(text), int(before), int(after)})
			}
		}
	}
	for _, text := range []string{"", "irq", "requireimport", "rrrequireiimport", "// é\xffimported '\x00require()'", "🕊import(0) require ", "requiRe impor"} {
		for start := -2; start <= len(text)+1; start++ {
			index, size := ast.TSTSImport(text, start)
			trace.Imports = append(trace.Imports, importCase{[]byte(text), start, index, size})
		}
	}

	var owner binder.Binder
	node := new(ast.Node)
	first := binder.TSTSDeclaration(&owner, node)
	second := binder.TSTSDeclaration(&owner, nil)
	alias := first[:]
	alias[0] = nil
	appended := append(second, node)
	appended[0] = node
	trace.Declarations = []int{len(first), cap(first), len(second), cap(second), len(appended)}
	if first[0] != nil || second[0] != nil || appended[1] != node {
		panic("unexpected binder slice sharing")
	}
	scanner.TSTSTags(nil, "no tag")
	trace.ScannerNil = panicText(func() { scanner.TSTSTags(nil, "@") })
	trace.BinderNil = panicText(func() { binder.TSTSDeclaration(nil, node) })
	if err := json.NewEncoder(os.Stdout).Encode(trace); err != nil {
		panic(err)
	}
}
