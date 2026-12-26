package inventory

import "testing"

func TestPlacement(t *testing.T) {
	list := []Item{{Detail{}, 1, "a", "weapon", "axe", "grid:0:0"}, {Detail{}, 1, "b", "weapon", "sword", "weapon1"}}
	for _, tc := range []struct {
		x, y      int
		to        string
		stash, ok bool
	}{{0, 2, "grid", false, false}, {1, 1, "grid", false, true}, {11, 3, "grid", false, false}, {11, 7, "stash", false, false}, {11, 7, "stash", true, true}, {0, 0, "boots", true, false}} {
		_, e := Destination(list, Move{UID: "b", Col: tc.x, Row: tc.y, To: tc.to}, tc.stash)
		if (e == nil) != tc.ok {
			t.Fatal(tc)
		}
	}
}
