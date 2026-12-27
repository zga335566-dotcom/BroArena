package network

import (
	"broarena/internal/world"
	"github.com/fxamacker/cbor/v2"
	"testing"
)

func TestOfflineReplication(t *testing.T) {
	var stream replication
	for i, sleep := range []bool{false, true, true, false, false} {
		frame := &world.Snapshot{Tick: uint64(i + 1), T: int64(10 + i)}
		if i < 4 {
			frame.Players = []world.Player{{ID: 2, Sleeping: sleep}}
		}
		data, err := stream.encode(frame, 1)
		var msg []any
		if err != nil || cbor.Unmarshal(data, &msg) != nil || len(msg) != 16 {
			t.Fatal("frame", err)
		}
		switch i {
		case 2:
			if msg[10] != nil {
				t.Fatal("repeated update")
			}
		case 4:
			if msg[11].([]any)[0] != uint64(2) {
				t.Fatal("missing removal")
			}
		default:
			row := msg[10].([]any)[0].([]any)
			if len(row) != 10 || row[9] != sleep {
				t.Fatal(row)
			}
		}
		stream.previous = frame
	}
}
