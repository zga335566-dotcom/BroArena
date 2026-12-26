package network

import (
	"broarena/internal/world"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
)

type entry struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	File string `json:"file"`
}
type manifest struct {
	Default string  `json:"default"`
	Maps    []entry `json:"maps"`
}

// Only the explicitly enabled local development listener may edit map sources.
// Live instances keep their validated terrain until a restart.
func Maps(dir, origin string, edit bool, next http.Handler) http.Handler {
	var mu sync.Mutex
	valid := regexp.MustCompile("^[a-z0-9]+(-[a-z0-9]+)*$")
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/maps" && !strings.HasPrefix(r.URL.Path, "/api/maps/") {
			next.ServeHTTP(w, r)
			return
		}
		mu.Lock()
		defer mu.Unlock()
		w.Header().Set("Cache-Control", "no-store")
		index := filepath.Join(dir, "index.json")
		raw, e := os.ReadFile(index)
		var idx manifest
		if e != nil || json.Unmarshal(raw, &idx) != nil {
			fail(w, 500)
			return
		}
		if r.Method == "GET" && r.URL.Path == "/api/maps" {
			reply(w, 200, idx)
			return
		}
		ip, _, _ := net.SplitHostPort(r.RemoteAddr)
		if !edit || !net.ParseIP(ip).IsLoopback() || r.Header.Get("X-Forwarded-For") != "" || r.Header.Get("Origin") != origin || !strings.HasPrefix(origin, "http://127.0.0.1:") {
			fail(w, 403)
			return
		}
		name := strings.TrimPrefix(r.URL.Path, "/api/maps/")
		var payload []byte
		var m world.Map
		var meta entry
		if r.Method == "POST" || r.Method == "PUT" {
			payload, e = io.ReadAll(http.MaxBytesReader(w, r.Body, 4<<20))
			if e != nil || json.Unmarshal(payload, &m) != nil || json.Unmarshal(payload, &meta) != nil || meta.Name == "" || m.Width < 8 || m.Height < 8 || m.Width > 2048 || m.Height > 2048 || len(m.Tiles) != m.Height {
				fail(w, 400)
				return
			}
			for _, line := range m.Tiles {
				if len(line) != m.Width {
					fail(w, 400)
					return
				}
			}
			for _, o := range m.Objects {
				if o.X < 0 || o.Y < 0 || o.X >= m.Width || o.Y >= m.Height {
					fail(w, 400)
					return
				}
			}
			if r.Method == "POST" && r.URL.Path == "/api/maps" {
				name = m.ID
			} else if r.Method != "PUT" || name != m.ID {
				fail(w, 400)
				return
			}
		} else if r.Method != "DELETE" {
			fail(w, 405)
			return
		}
		if !valid.MatchString(name) || name == "index" || len(name) > 80 {
			fail(w, 400)
			return
		}
		at := -1
		for i, v := range idx.Maps {
			if v.ID == name {
				at = i
			}
		}
		if (at < 0) != (r.Method == "POST") {
			fail(w, 409)
			return
		}
		file := filepath.Join(dir, name+".json")
		meta.File = name + ".json"
		if r.Method == "DELETE" {
			if name == idx.Default {
				fail(w, 409)
				return
			}
			idx.Maps = append(idx.Maps[:at], idx.Maps[at+1:]...)
		} else if at >= 0 {
			idx.Maps[at] = meta
		} else {
			idx.Maps = append(idx.Maps, meta)
		}
		write := func(dst string, b []byte) error {
			f, e := os.CreateTemp(dir, ".map-*")
			if e != nil {
				return e
			}
			defer os.Remove(f.Name())
			_, e = f.Write(b)
			err := f.Close()
			if e != nil {
				return e
			}
			if err != nil {
				return err
			}
			return os.Rename(f.Name(), dst)
		}
		b, _ := json.MarshalIndent(idx, "", "  ")
		if r.Method == "DELETE" {
			if write(index, b) != nil || os.Remove(file) != nil {
				fail(w, 500)
				return
			}
			reply(w, 200, map[string]bool{"ok": true})
			return
		}
		if write(file, payload) != nil || write(index, b) != nil {
			fail(w, 500)
			return
		}
		reply(w, 200, json.RawMessage(payload))
	})
}
