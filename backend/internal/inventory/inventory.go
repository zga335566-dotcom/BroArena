// Package inventory validates complete item footprints and equipment destinations.
package inventory

import (
	"errors"
	"fmt"
	"strconv"
)

var Conflict = errors.New("inventory changed or move denied")

type Detail struct {
	Trophy  string `json:"trophy,omitempty"`
	Quality string `json:"quality,omitempty"`
	Suffix  string `json:"suffix,omitempty"`
	Power   int    `json:"suffixValue,omitempty"`
	Damage  int    `json:"damage,omitempty"`
	Crafter string `json:"crafter,omitempty"`
	Crafted bool   `json:"crafted,omitempty"`
	Trash   bool   `json:"trash,omitempty"`
}
type Command struct {
	Revision    int64
	Kind, Value string
	Moves       []Move
}
type Item struct {
	Detail
	Count  int    `json:"count,omitempty"`
	UID    string `json:"uid"`
	Kind   string `json:"kind"`
	Weapon string `json:"weapon,omitempty"`
	Slot   string `json:"-"`
}
type Move struct {
	Revision int64  `json:"revision"`
	UID      string `json:"uid"`
	To       string `json:"to"`
	Col      int    `json:"col"`
	Row      int    `json:"row"`
}
type Cell struct{ X, Y int }

func Cells(i Item) []Cell {
	name := i.Kind
	if name == "weapon" {
		name = i.Weapon
	}
	w, h := 1, 1
	switch name {
	case "axe":
		return []Cell{{0, 0}, {1, 0}, {0, 1}, {0, 2}}
	case "pickaxe":
		return []Cell{{0, 0}, {1, 0}, {2, 0}, {1, 1}, {1, 2}, {1, 3}}
	case "armor", "bow":
		w, h = 2, 3
	case "boots", "summonhorn":
		w, h = 2, 2
	case "longsword", "firestaff", "poisonstaff":
		h = 4
	case "bonedagger", "impclaw", "sling", "throwingknife", "icestaff", "wogolstaff", "ashstaff", "mudstaff", "bonestaff":
		h = 2
	case "sword", "horncleaver", "ogrefang", "maskedblade", "scalesickle", "mudmace", "icehammer", "spear", "funeralscythe", "crossbow", "blowgun":
		h = 3
	case "ring", "clump", "ear", "potion", "wood", "ore", "trophy":
	default:
		return nil
	}
	cells := make([]Cell, 0, w*h)
	for y := range h {
		for x := range w {
			cells = append(cells, Cell{x, y})
		}
	}
	return cells
}
func allowed(kind, slot string) bool {
	switch kind {
	case "weapon":
		return slot == "weapon1" || slot == "weapon2"
	case "boots", "armor":
		return kind == slot
	case "ring":
		return len(slot) == 5 && slot[:4] == "ring" && slot[4] >= '0' && slot[4] <= '9'
	}
	return false
}
func (i Item) Place() (string, int, int) {
	var col, row int
	var bag string
	if len(i.Slot) > 5 && (i.Slot[:5] == "grid:" || i.Slot[:6] == "stash:") {
		for k, c := range i.Slot {
			if c == ':' {
				bag = i.Slot[:k]
				fmt.Sscanf(i.Slot[k+1:], "%d:%d", &col, &row)
				break
			}
		}
		return bag, col, row
	}
	return i.Slot, 0, 0
}
func Destination(items []Item, cmd Move, nearStash bool) (string, error) {
	var source Item
	used := map[Cell]bool{}
	for _, i := range items {
		bag, x, y := i.Place()
		if i.UID == cmd.UID {
			source = i
			if bag == "stash" && !nearStash {
				return "", Conflict
			}
			continue
		}
		if bag != cmd.To {
			continue
		}
		if bag != "stash" && bag != "grid" {
			return "", Conflict
		}
		for _, c := range Cells(i) {
			used[Cell{x + c.X, y + c.Y}] = true
		}
	}
	if source.UID == "" || len(Cells(source)) == 0 {
		return "", Conflict
	}
	if allowed(source.Kind, cmd.To) {
		return cmd.To, nil
	}
	rows := 5
	if cmd.To == "stash" && nearStash {
		rows = 10
	} else if cmd.To != "grid" {
		return "", Conflict
	}
	if cmd.Col < 0 || cmd.Row < 0 || cmd.Col >= 12 || cmd.Row >= rows {
		return "", Conflict
	}
	for _, c := range Cells(source) {
		x, y := cmd.Col+c.X, cmd.Row+c.Y
		if x >= 12 || y >= rows || used[Cell{x, y}] {
			return "", Conflict
		}
	}
	return cmd.To + ":" + strconv.Itoa(cmd.Col) + ":" + strconv.Itoa(cmd.Row), nil
}
