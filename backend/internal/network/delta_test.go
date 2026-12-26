package network

import (
	"broarena/internal/world"
	"encoding/binary"
	"github.com/fxamacker/cbor/v2"
	"math"
	"testing"
)

func TestReplication(t *testing.T) {
	var stream replication
	frame := &world.Snapshot{T: 100, Tick: 1, Players: []world.Player{{ID: 1}, {ID: 2}}, Objects: []world.Object{{ID: "a"}}}
	read := func(f *world.Snapshot) []any {
		b, e := stream.encode(f, 1)
		if e != nil {
			t.Fatal(e)
		}
		var data []any
		if e = cbor.Unmarshal(b, &data); e != nil {
			t.Fatal(e)
		}
		return data
	}
	if d := read(frame); d[0] != int64(-1) || len(d[10].([]any)) != 2 {
		t.Fatal(d)
	}
	stream.previous = frame
	next := *frame
	next.Tick = 5
	next.T = 240
	if d := read(&next); d[0] != uint64(1) || d[10] != nil || d[12] != nil {
		t.Fatal(d)
	}
	next.Players = next.Players[:1]
	next.Objects = nil
	if d := read(&next); d[11].([]any)[0] != uint64(2) || d[13].([]any)[0] != "a" {
		t.Fatal(d)
	}
	next.T = 3200
	if d := read(&next); d[0] != int64(-1) || d[11] != nil || d[13] != nil {
		t.Fatal(d)
	}
}
func TestBinaryInput(t *testing.T) {
	var i world.Input
	b := make([]byte, 13)
	b[0] = 1
	b[1] = 7
	binary.LittleEndian.PutUint32(b[5:], math.Float32bits(-.75))
	if !readInput(b, &i) || i.DX != -.75 || i.Seq != 7 {
		t.Fatal(i)
	}
	binary.LittleEndian.PutUint32(b[9:], 0x7fc00000)
	if readInput(b, &i) || readInput(b[:12], &i) {
		t.Fatal("invalid input")
	}
}
