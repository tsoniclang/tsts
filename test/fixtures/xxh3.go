package main

import (
	"fmt"

	"github.com/zeebo/xxh3"
)

func main() {
	seed := uint32(0xeffeedba)
	for length := 0; length <= 256; length++ {
		data := make([]byte, length)
		for sample := 0; sample < 6; sample++ {
			for index := range data {
				switch sample {
				case 0:
					data[index] = 0
				case 1:
					data[index] = 0xff
				case 2:
					data[index] = 0xaa
				default:
					seed = seed*1664525 + 1013904223
					data[index] = byte(seed >> 24)
				}
			}
			digest := xxh3.Hash128(data)
			fmt.Printf("%016x%016x:%016x:%x\n", digest.Hi, digest.Lo, xxh3.Hash(data), data)
		}
	}
}
