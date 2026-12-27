package persistence

import (
	"broarena/internal/inventory"
	"broarena/internal/progression"
	"broarena/internal/world"
	"database/sql"
	"encoding/json"
	"strconv"
)

func items(tx *sql.Tx, id int64) ([]inventory.Item, error) {
	rows, e := tx.Query("SELECT id,kind,coalesce(weapon,''),slot,quantity,detail FROM items WHERE character=?", id)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	var all []inventory.Item
	for rows.Next() {
		var i inventory.Item
		var uid int64
		var detail string
		if e = rows.Scan(&uid, &i.Kind, &i.Weapon, &i.Slot, &i.Count, &detail); e != nil {
			return nil, e
		}
		if e = json.Unmarshal([]byte(detail), &i.Detail); e != nil {
			return nil, e
		}
		i.UID = "item-" + strconv.FormatInt(uid, 10)
		all = append(all, i)
	}
	return all, rows.Err()
}
func (s *Store) Move(id int64, m inventory.Move, stash bool) error {
	return s.transaction(func(tx *sql.Tx) error {
		r, e := tx.Exec("UPDATE characters SET revision=revision+1 WHERE id=? AND revision=? AND hp>0", id, m.Revision)
		if e != nil {
			return e
		}
		if n, _ := r.RowsAffected(); n != 1 {
			return inventory.Conflict
		}
		list, e := items(tx, id)
		if e != nil {
			return e
		}
		slot, e := inventory.Destination(list, m, stash)
		if e != nil {
			return e
		}
		r, e = tx.Exec("UPDATE items SET slot=? WHERE character=? AND 'item-'||id=?", slot, id, m.UID)
		if e != nil {
			return e
		}
		if n, _ := r.RowsAffected(); n != 1 {
			return inventory.Conflict
		}
		return nil
	})
}
func (s *Store) Character(id int64, stash bool) (map[string]any, error) {
	var result map[string]any
	err := s.transaction(func(tx *sql.Tx) error {
		var revision, level, xp, points, until int64
		var active, skills, quest, version string
		var done bool
		var pos world.Position
		e := tx.QueryRow("SELECT revision,level,xp,skill_points,courage_until,active_slot,skills,quest,tree_version,tutorial_done,zone,x,y,hp,facing FROM characters WHERE id=?", id).Scan(&revision, &level, &xp, &points, &until, &active, &skills, &quest, &version, &done, &pos.Map, &pos.X, &pos.Y, &pos.HP, &pos.Facing)
		if e != nil {
			return e
		}
		list, e := items(tx, id)
		if e != nil {
			return e
		}
		rings := make([]any, 10)
		grid := []any{}
		bag := map[string]any{"revision": revision}
		var maxID int64
		for _, i := range list {
			uid, _ := strconv.ParseInt(i.UID[5:], 10, 64)
			maxID = max(uid, maxID)
			slot, x, y := i.Place()
			if (slot == "stash") != stash {
				continue
			}
			switch slot {
			case "grid", "stash":
				grid = append(grid, map[string]any{"col": x, "row": y, "item": i})
			default:
				if len(slot) == 5 && slot[:4] == "ring" && slot[4] >= '0' && slot[4] <= '9' {
					rings[slot[4]-'0'] = i
				} else {
					bag[slot] = i
				}
			}
		}
		bag["grid"] = grid
		bag["nextUid"] = maxID + 1
		if stash {
			result = bag
			return nil
		}
		bag["activeSlot"] = active
		bag["rings"] = rings
		state, err := decodeProgress(progression.State{Revision: revision, Level: int(level), Points: int(points), Version: version}, skills, quest)
		if err != nil {
			return err
		}
		build, err := progression.Game.Restore(state)
		if err != nil {
			return err
		}
		result = map[string]any{"revision": revision, "inventory": bag, "location": pos, "tutorialDone": done, "quest": json.RawMessage(quest), "buffs": map[string]any{"courageUntil": until}, "progress": map[string]any{
			"level": level, "xp": xp, "skillPoints": points, "unlocked": build.Learned, "stats": build.Stats, "unlocks": build.Unlocks,
			"profession": build.Profession, "achievements": build.Achievements,
		}}
		return nil
	})
	return result, err
}
