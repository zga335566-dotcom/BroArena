package network_test

import (
	"broarena/internal/auth"
	"broarena/internal/world"
	"context"
	"encoding/json"
	"github.com/coder/websocket"
	"github.com/fxamacker/cbor/v2"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestSpatialWebSocket(t *testing.T) {
	testSpatial(t, "broarena.v2")
}
func TestSpatialBinary(t *testing.T) {
	testSpatial(t, "broarena.v3")
}
func testSpatial(t *testing.T, protocol string) {
	s := startAt(t, t.TempDir()+"/test.db", world.Open, world.Position{Map: "dense-forest", X: 120, Y: 120, HP: 100})
	const count = 100
	clients := make([]*websocket.Conn, count)
	for i := range clients {
		token := auth.Secret()
		nick := "Player" + strings.Repeat("x", i%10) + string(rune('A'+i/10))
		u, err := s.store.Register("guest"+nick, []byte{1}, []byte{1}, auth.Digest(token), time.Now().Unix()+300)
		if err != nil {
			t.Fatal(err)
		}
		if err = s.store.Nickname(u.ID, nick); err != nil {
			t.Fatal(err)
		}
		if err = s.store.Save(map[int64]world.Position{u.ID: {Map: "dense-forest", X: float64(880 + 2000*((i/5)%5)), Y: float64(880 + 1536*(i/25)), HP: 100, Facing: 1}}); err != nil {
			t.Fatal(err)
		}
		clients[i] = s.connect(token, protocol)
	}
	defer func() {
		for _, c := range clients {
			c.CloseNow()
		}
	}()
	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	start := time.Now().Add(time.Second / 4)
	var wg sync.WaitGroup
	traffic := [count]int{}
	for i, c := range clients {
		wg.Go(func() {
			n := 0
			known := map[int64]bool{}
			var tick int64
			for n < 40 {
				kind, data, e := c.Read(ctx)
				if e != nil {
					t.Error(e)
					return
				}
				var f world.Snapshot
				if protocol == "broarena.v3" {
					var parts []cbor.RawMessage
					if kind != websocket.MessageBinary || cbor.Unmarshal(data, &parts) != nil || len(parts) != 16 {
						t.Error("binary packet")
						return
					}
					var base int64
					var rows [][]cbor.RawMessage
					var removed []int64
					if cbor.Unmarshal(parts[0], &base) != nil || base != -1 && tick != base || cbor.Unmarshal(parts[1], &tick) != nil || cbor.Unmarshal(parts[2], &f.T) != nil || cbor.Unmarshal(parts[10], &rows) != nil || cbor.Unmarshal(parts[11], &removed) != nil {
						t.Error("broken delta")
						return
					}
					if base == -1 {
						clear(known)
					}
					for _, id := range removed {
						delete(known, id)
					}
					for _, row := range rows {
						var id int64
						if len(row) == 0 || cbor.Unmarshal(row[0], &id) != nil {
							t.Error("bad row")
							return
						}
						known[id] = true
					}
					for id := range known {
						f.Players = append(f.Players, world.Player{ID: id})
					}
				} else if err := json.Unmarshal(data, &f); err != nil {
					t.Error(err)
					return
				}
				if f.T < start.UnixMilli() {
					continue
				}
				if len(f.Players) != 5 {
					t.Errorf("client %d saw %d", i, len(f.Players))
					return
				}
				for _, p := range f.Players {
					if (int(p.ID)-1)/5 != i/5 {
						t.Error("distant player")
						return
					}
				}
				n++
				traffic[i] += len(data)
			}
		})
	}
	wg.Wait()
	total := 0
	for _, n := range traffic {
		total += n
	}
	t.Logf("100 WS peers 20 groups 40 frames each %.1f KiB/s at 20 Hz", float64(total)/2048)
}
