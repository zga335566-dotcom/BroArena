package network

import (
	"broarena/internal/inventory"
	"broarena/internal/progression"
	"broarena/internal/world"
	"errors"
	"net/http"
	"strings"
)

func (s *Server) progress(w http.ResponseWriter, r *http.Request, id int64, nick string) {
	if nick == "" {
		fail(w, 403)
		return
	}
	if r.Method == http.MethodGet {
		b, err := s.store.Progression(id)
		if err != nil {
			fail(w, 500)
			return
		}
		reply(w, 200, map[string]any{"catalog": progression.Game.Catalog(), "character": b})
		return
	}
	var cmd struct {
		Revision *int64 `json:"revision"`
		Node     string `json:"node"`
		Version  string `json:"version"`
	}
	if !body(w, r, &cmd) {
		return
	}
	op := strings.TrimPrefix(r.URL.Path, "/api/progression/")
	if cmd.Revision == nil || *cmd.Revision < 0 || cmd.Version == "" || (cmd.Node == "") != (op == "reset-all") {
		fail(w, 400)
		return
	}
	result, err := s.changeProgress(id, *cmd.Revision, cmd.Version, op, cmd.Node)
	switch {
	case err == nil:
		reply(w, 200, result)
	case errors.Is(err, inventory.Conflict):
		fail(w, 409)
	case errors.Is(err, progression.ErrDenied), errors.Is(err, progression.ErrInvalid):
		fail(w, 422)
	default:
		fail(w, 500)
	}
}
func legacySkill(id string) bool {
	switch id {
	case "up1", "up2", "up3", "down1", "down2", "down3":
		return true
	}
	return false
}

func (s *Server) changeProgress(id, rev int64, version, op, node string) (progression.Build, error) {
	var result progression.Build
	err := s.engine.ProgressionChange(id, func() (world.Bonuses, error) {
		p, ok := s.engine.Current(id)
		if !ok || p.HP <= 0 || p.Map == "test-arena" {
			return world.Bonuses{}, inventory.Conflict
		}
		var err error
		result, err = s.store.ChangeProgression(id, rev, version, op, node)
		if err != nil {
			return world.Bonuses{}, err
		}
		return world.BonusesFor(result), nil
	})
	return result, err
}
