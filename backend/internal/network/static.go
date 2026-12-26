package network

import (
	"bytes"
	"io/fs"
	"net/http"
	"os"
	"path"
	"strings"
	"time"
)

// Static permits only client build files, never database files or source code.
func Static(root string, api http.Handler) (http.Handler, error) {
	files, err := os.OpenRoot(root)
	if err != nil {
		return nil, err
	}
	index, err := files.ReadFile("index.html")
	if err != nil {
		files.Close()
		return nil, err
	}
	if !bytes.Contains(index, []byte("broarena-protocol")) {
		index = bytes.Replace(index, []byte("<head>"), []byte("<head><meta name=\"broarena-protocol\" content=\"2\">"), 1)
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := strings.TrimPrefix(r.URL.Path, "/")
		if strings.HasPrefix(p, "api/") || p == "metrics" || p == "health" {
			api.ServeHTTP(w, r)
			return
		}
		if r.Method != "GET" && r.Method != "HEAD" {
			fail(w, 405)
			return
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		if p == "" || p == "index.html" {
			w.Header().Set("Cache-Control", "no-store")
			http.ServeContent(w, r, "index.html", time.Time{}, bytes.NewReader(index))
			return
		}
		if !fs.ValidPath(p) || strings.Contains(p, "\\") {
			http.NotFound(w, r)
			return
		}
		if p != "editor.html" {
			switch path.Ext(p) {
			case ".js", ".css", ".png", ".ico", ".woff2", ".svg", ".json", ".jpg", ".webp", ".ogg", ".mp3":
			default:
				http.NotFound(w, r)
				return
			}
		}
		f, e := files.Open(p)
		if e != nil {
			http.NotFound(w, r)
			return
		}
		defer f.Close()
		info, e := f.Stat()
		if e != nil || !info.Mode().IsRegular() {
			http.NotFound(w, r)
			return
		}
		http.ServeContent(w, r, p, info.ModTime(), f)
	}), nil
}
