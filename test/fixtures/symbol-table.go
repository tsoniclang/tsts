package main

import (
	"encoding/json"
	"os"
	"strconv"

	"github.com/microsoft/TypeScript/tsc/internal/ast"
)

func main() {
	names := []string{"", "\xfeindex", "\xffindex", "\xef\xbf\xbdindex", "__proto__", "a\x00b", "\xc3\xa9", "e\xcc\x81"}
	for index := range 36 {
		names = append(names, "key"+strconv.Itoa(index))
	}
	symbols := make([]*ast.Symbol, len(names))
	ids := make(map[*ast.Symbol]int)
	ordinals := make(map[string]int)
	for index, name := range names {
		symbols[index] = ast.NewSymbol()
		symbols[index].SetName(name)
		ids[symbols[index]] = index
		ordinals[name] = index
	}

	type snapshotRow struct {
		Entries   [][2]int
		Positions []int
	}
	var rows []snapshotRow
	snapshot := func(table ast.SymbolTable) {
		entries := make([][2]int, 0, table.Len())
		for name, symbol := range table.All() {
			entries = append(entries, [2]int{ordinals[name], ids[symbol]})
		}
		positions := make([]int, len(names))
		for index, name := range names {
			positions[index] = table.Find(name)
		}
		rows = append(rows, snapshotRow{entries, positions})
	}

	snapshot(nil)
	for _, capacity := range []int{0, 80} {
		table := ast.NewSymbolTableWithCapacity(capacity)
		snapshot(table)
		for index, name := range names {
			if !table.AddIfAbsent(name, symbols[index]) || table.AddIfAbsent(name, symbols[0]) {
				panic("unexpected insert result")
			}
			switch index + 1 {
			case 1, 15, 16, 17, len(names):
				snapshot(table)
			}
		}
		clone := table.Clone()
		table.Set(names[1], symbols[2])
		table.Set(names[3], symbols[2])
		snapshot(table)
		table.Delete(names[0])
		table.Delete(names[16])
		table.Delete(names[0])
		table.Delete(names[len(names)-1])
		table.Set(names[0], symbols[2])
		snapshot(table)
		snapshot(clone)
		clone.Clear()
		snapshot(clone)
		snapshot(table)
		clone.Set(names[1], symbols[4])
		snapshot(clone)
		table.Clear()
		snapshot(table)
	}
	if err := json.NewEncoder(os.Stdout).Encode(rows); err != nil {
		panic(err)
	}
}
