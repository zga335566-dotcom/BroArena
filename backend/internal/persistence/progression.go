package persistence

import (
	"broarena/internal/inventory"
	"broarena/internal/progression"
	"database/sql"
	"encoding/json"
	"math"
)

type queryRow interface{ QueryRow(string, ...any) *sql.Row }

func readProgress(db queryRow, id int64) (progression.State, error) {
	var st progression.State
	var raw, quest string
	err := db.QueryRow("SELECT level,skill_points,skills,revision,quest,tree_version FROM characters WHERE id=?", id).Scan(&st.Level, &st.Points, &raw, &st.Revision, &quest, &st.Version)
	if err != nil {
		return st, err
	}
	return decodeProgress(st, raw, quest)
}

func decodeProgress(st progression.State, raw, quest string) (progression.State, error) {
	var q struct{ Smith string }
	if json.Unmarshal([]byte(raw), &st.Learned) != nil || json.Unmarshal([]byte(quest), &q) != nil {
		return st, progression.ErrInvalid
	}
	st.Achievements = []string{}
	if q.Smith == "done" {
		st.Achievements = append(st.Achievements, "smith_done")
	}
	return st, nil
}
func (s *Store) Progression(id int64) (progression.Build, error) {
	st, err := readProgress(s.db, id)
	if err != nil {
		return progression.Build{}, err
	}
	return progression.Game.Restore(st)
}

// Shared by the legacy skill command and versioned API. The first write
// acquires SQLite's writer lock. Any failed validation rolls back the revision.
func (s *Store) ChangeProgression(id, rev int64, version, op, node string) (progression.Build, error) {
	var out progression.Build
	err := s.transaction(func(tx *sql.Tx) error {
		if version != progression.Game.Version() || rev < 0 || rev >= 1<<53 {
			return inventory.Conflict
		}
		if err := claimRevision(tx, id, rev); err != nil {
			return err
		}
		st, err := readProgress(tx, id)
		if err != nil {
			return err
		}
		st.Revision = rev
		out, err = progression.Game.Change(st, op, node)
		if err != nil {
			return err
		}
		raw, err := json.Marshal(out.Learned)
		if err != nil {
			return err
		}
		_, err = tx.Exec("UPDATE characters SET skills=?,skill_points=?,hp=min(hp,?) WHERE id=?", string(raw), out.Points, int(math.Round(out.Stats["health"])), id)
		return err
	})
	if err != nil {
		return progression.Build{}, err
	}
	return out, nil
}
func claimRevision(tx *sql.Tx, id, rev int64) error {
	r, err := tx.Exec("UPDATE characters SET revision=revision+1 WHERE id=? AND revision=? AND hp>0", id, rev)
	if err != nil {
		return err
	}
	if n, _ := r.RowsAffected(); n != 1 {
		return inventory.Conflict
	}
	return nil
}
