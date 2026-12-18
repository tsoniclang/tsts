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
	"github.com/microsoft/TypeScript/tsc/internal/core"
	"github.com/microsoft/TypeScript/tsc/internal/diagnostics"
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

type token struct {
	Kind, Flags, FullStart, Start, End, Directives int
	Value                                          []byte
}

type scanCase struct {
	Text       []byte
	Skip, JSX  bool
	Tokens     []token
	Errors     [][6]int
	Directives [][3]int
}

type identifierCase struct {
	Text, Value         []byte
	Variant, End, Flags int
	Valid               bool
}

func scan(text string, skip, jsx bool) scanCase {
	result := scanCase{Text: []byte(text), Skip: skip, JSX: jsx}
	reader := scanner.NewScanner()
	reader.SetText(text)
	reader.SetSkipTrivia(skip)
	if jsx {
		reader.SetLanguageVariant(core.LanguageVariantJSX)
		reader.SetSkipJSDocLeadingAsterisks(true)
	}
	reader.SetOnError(func(message *diagnostics.Message, start, length int, args ...any) {
		result.Errors = append(result.Errors, [6]int{int(message.Code()), start, length, len(args), reader.TokenEnd(), int(reader.TokenFlags())})
	})
	for {
		kind := reader.Scan()
		result.Tokens = append(result.Tokens, token{
			int(kind), int(reader.TokenFlags()), reader.TokenFullStart(), reader.TokenStart(),
			reader.TokenEnd(), len(reader.CommentDirectives()), []byte(reader.TokenValue()),
		})
		if kind == ast.KindEndOfFile {
			break
		}
	}
	for _, directive := range reader.CommentDirectives() {
		result.Directives = append(result.Directives, [3]int{directive.Loc.Pos(), directive.Loc.End(), int(directive.Kind)})
	}
	return result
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
		Scans        []scanCase
		Identifiers  []identifierCase
		Declarations []int
		ScannerNil   string
		ScanNil      string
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

	for _, text := range []string{
		"", "a_Z1 $true this constructor export while A$0 class", "x\\u0061 #name #\\u{10400} \\u0041 \\u{10400} \\u0000 \\",
		"π𐐀a a\u0300 変数 \u00a0\v\f\t \u2003\n\r\n\t x\u2028y\u2029z", "x\x00y\xff\x80", "é\xf0\x9f", "abc\ufffd",
		"! != !== = == === => ++ += -- -= / /= * *= ** **= % %= ^ ^= & &= && &&= | |= || ||=",
		"(){}[]:;,~@ + - ? ?. ?.2 ?? ??= ... .. . .2 < << <<= <= > >> >>= >= </ </* */",
		"'ü' \"hello\" `template` `head${ # #!not-a-hashbang", "#!node 🥚\r\nconst x=1", "#!\u2028x",
		"0 1 2 3 4 5 6 7 8 9 10.25e4 012 0xA 0XA 0X0a 0xA 0xF_Fn 0b01 0B10n 0O77n 0o1 0x 0o 0b",
		"/// @ts-ignore\r\nfoo // @ts-expect-error\u2028bar", "/* @ts-ignore */x /** @deprecated @see */y\n * * z",
		"/** é\u2029 * @ts-expect-error */x /**/ /** @link */y", " /* unclosed", "/** @deprecated **", "// last",
		"<<<<<<< HEAD\nx\n||||||| parent\ny\n=======\nz\n>>>>>>> branch", "x <<<<<<< not a marker",
	} {
		for _, skip := range []bool{false, true} {
			for _, jsx := range []bool{false, true} {
				trace.Scans = append(trace.Scans, scan(text, skip, jsx))
			}
		}
	}
	trace.ScanNil = panicText(func() { (*scanner.Scanner).Scan(nil) })
	for _, text := range []string{
		"", "9", "abc-Z", "a$b$1", "xπ.abc", "x\\u0061!", "\\u{10400}abc", "\\uD801\\uDC00",
		"ab\\uD801\\uDC00x", "\\uD801\\u0061", "\\uD801", "x\\uD801", "a\xff",
	} {
		for _, variant := range scanner.TSTSVariants {
			reader := scanner.NewScanner()
			reader.SetText(text)
			valid := scanner.TSTSIdentifier(reader, 0, variant)
			trace.Identifiers = append(trace.Identifiers, identifierCase{
				[]byte(text), []byte(reader.TokenValue()), int(variant), reader.TokenEnd(), int(reader.TokenFlags()), valid,
			})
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
