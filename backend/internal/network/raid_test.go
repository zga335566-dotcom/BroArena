package network_test

import (
	"broarena/internal/world"
	"context"
	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
	"testing"
	"time"
)

func TestSeparateRaids(t *testing.T) {
	pos := world.Position{Map: "thunderfang", X: 224, Y: 166, HP: 100, Facing: 1}
	path := t.TempDir() + "/raid.sqlite"
	s := startAt(t, path, world.Open, pos)
	a, b, c, d := s.register("North"), s.register("East"), s.register("South"), s.register("West")
	s.call("party/invite", a, `{"nick":"East"}`, 200)
	s.call("party/accept", b, `{"nick":"North"}`, 200)
	s.call("party/invite", c, `{"nick":"West"}`, 200)
	s.call("party/accept", d, `{"nick":"South"}`, 200)
	s.close()
	s = startAt(t, path, world.Party, pos)
	ca, cb, cc, cd := s.ws(a), s.ws(b), s.ws(c), s.ws(d)
	observe(t, ca, 2, "East", 224)
	observe(t, cc, 2, "West", 224)
	ctx, cancel := context.WithTimeout(t.Context(), 3*time.Second)
	defer cancel()
	for _, seq := range []uint64{1, 1, 2} {
		if err := wsjson.Write(ctx, ca, world.Input{Type: "attack", AimX: 224, AimY: 144, Seq: seq}); err != nil {
			t.Fatal(err)
		}
	}
	var after int64
	for _, conn := range []*websocket.Conn{ca, cb, cc, cd} {
		for {
			var frame world.Snapshot
			if err := wsjson.Read(ctx, conn, &frame); err != nil {
				t.Fatal(err)
			}
			if frame.T < after || len(frame.Players) != 2 {
				continue
			}
			if conn == ca || conn == cb {
				if frame.Raid.Boss.HP == 500 {
					continue
				}
				if frame.Raid.Boss.HP != 497 {
					t.Fatal("duplicate damage")
				}
				after = frame.T
			} else if frame.Raid.Boss.HP != 500 {
				t.Fatal("boss state crossed a party boundary")
			}
			break
		}
	}
	s.call("inventory/move", a, `{"uid":"item-1","to":"grid","col":1,"row":1,"revision":0}`, 200)
	s.call("inventory/move", a, `{"uid":"item-1","to":"weapon1","revision":0}`, 409)
	s.call("character", a, "", 200)
}
