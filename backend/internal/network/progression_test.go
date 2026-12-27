package network_test

import (
	"broarena/internal/progression"
	"broarena/internal/world"
	"encoding/json"
	"net/http"
	"testing"
)

func TestProgressionHTTP(t *testing.T) {
	s := start(t, t.TempDir()+"/db", world.Solo)
	a := s.register("Alpha")
	b := s.register("Bravo")
	observe(t, s.ws(a), 1, "Alpha", 120)
	if err := s.store.Reward(world.Key{Map: "first-hall", Mode: world.Solo, Owner: 1}, nil, map[int64]int{1: 75}); err != nil {
		t.Fatal(err)
	}
	read := func(token string) progression.Build {
		req, _ := http.NewRequest("GET", s.URL+"/api/progression", nil)
		req.Header.Set("X-Broarena-Session", token)
		res, err := s.Client().Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		var state struct {
			Catalog   json.RawMessage
			Character progression.Build
		}
		if err = json.NewDecoder(res.Body).Decode(&state); err != nil || res.StatusCode != 200 || len(state.Catalog) == 0 {
			t.Fatal(err, res.StatusCode)
		}
		return state.Character
	}
	if got := read(a); got.Points != 2 {
		t.Fatal(got)
	}
	learn := `{"revision":0,"version":"1","node":"up1"}`
	s.call("progression/learn", "", learn, 401)
	for _, bad := range []string{`{"node":"up1","version":"1"}`, `{"revision":0,"version":"1","node":"up1","points":100}`, learn + "{}"} {
		s.call("progression/learn", a, bad, 400)
	}
	s.call("progression/learn", a, `{"revision":0,"version":"old","node":"up1"}`, 409)
	s.call("progression/learn", a, `{"revision":0,"version":"1","node":"up2"}`, 422)
	s.call("progression/learn", a, learn, 200)
	s.call("progression/learn", a, learn, 409)
	s.call("character/command", a, `{"kind":"skill","value":"up2","revision":1}`, 200)
	if got := read(a); got.Stats["reach"] != 8 || got.Points != 0 {
		t.Fatal(got)
	}
	s.call("progression/reset", a, `{"revision":2,"version":"1","node":"up1"}`, 200)
	if got := read(a); got.Points != 2 || len(got.Learned) != 1 || got.Revision != 3 {
		t.Fatal(got)
	}
	if got := read(b); got.Revision != 0 || got.Points != 0 {
		t.Fatal(got)
	}
	s.call("progression/learn", a, `{"revision":3,"version":"1","node":"down1"}`, 200)
	s.call("progression/reset-all", a, `{"revision":4,"version":"1"}`, 200)
	if got := read(a); got.Stats["defense"] != 0 || got.Points != 2 {
		t.Fatal(got)
	}
}
