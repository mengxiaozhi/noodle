package server

import (
	"context"
	"encoding/json"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"strings"
	"testing"

	"github.com/poteto/noodle/internal/project"
)

func TestProjectAccess(t *testing.T) {
	s := httptest.NewServer(projectHandler(t.TempDir(), http.NotFoundHandler()))
	defer s.Close()
	for _, tc := range []struct {
		origin, host, marker string
		status               int
	}{
		{"https://example.com", "", "1", 403}, {s.URL, "evil.invalid", "1", 403}, {"", "", "1", 403}, {s.URL, "", "", 403}, {s.URL, "", "1", 422},
	} {
		req, err := http.NewRequest(http.MethodPost, s.URL+"/api/project/file", strings.NewReader("{}"))
		if err != nil {
			t.Fatal(err)
		}
		if tc.host != "" {
			req.Host = tc.host
		}
		req.Header.Set("Origin", tc.origin)
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-Noodle-Project", tc.marker)
		res, err := s.Client().Do(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if res.StatusCode != tc.status {
			t.Fatalf("%+v got %d", tc, res.StatusCode)
		}
	}
}

func TestProjectConfigAPI(t *testing.T) {
	dir := t.TempDir()
	cmd := exec.Command("git", "init", "-b", "main", dir)
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("git init: %s: %v", out, err)
	}
	base := projectHandler(dir, http.NotFoundHandler())
	request := func(method, body string) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, "http://127.0.0.1:3000/api/project/config", strings.NewReader(body))
		req.Header.Set("X-Noodle-Project", "1")
		req.Header.Set("Origin", "http://127.0.0.1:3000")
		req.Header.Set("Content-Type", "application/json")
		req = req.WithContext(context.WithValue(req.Context(), http.LocalAddrContextKey, &net.TCPAddr{IP: net.ParseIP("127.0.0.1"), Port: 3000}))
		w := httptest.NewRecorder()
		base.ServeHTTP(w, req)
		return w
	}
	get := request("GET", "")
	if get.Code != http.StatusOK {
		t.Fatal(get.Code, get.Body.String())
	}
	var initial struct {
		project.ConfigDocument
		Settings struct{ Mode string }
	}
	if err := json.Unmarshal(get.Body.Bytes(), &initial); err != nil || initial.Settings.Mode != "supervised" {
		t.Fatal(initial, err)
	}
	initial.Content = "mode = \"manual\"\n"
	data, _ := json.Marshal(initial.ConfigDocument)
	saved := request("POST", string(data))
	if saved.Code != http.StatusOK {
		t.Fatal(saved.Code, saved.Body.String())
	}
	file, err := os.ReadFile(dir + "/.noodle.toml")
	if err != nil || string(file) != initial.Content {
		t.Fatal(string(file), err)
	}
	if stale := request("POST", string(data)); stale.Code != http.StatusConflict {
		t.Fatal("stale save", stale.Code)
	}
	if bad := request("POST", `{"content":"[broken","version":"x"}`); bad.Code != http.StatusUnprocessableEntity {
		t.Fatal("invalid TOML", bad.Code)
	}
	// A browser request without the project marker cannot read settings.
	forbidden := httptest.NewRecorder()
	req := httptest.NewRequest("GET", "http://127.0.0.1:3000/api/project/config", nil)
	base.ServeHTTP(forbidden, req)
	if forbidden.Code != http.StatusForbidden {
		t.Fatal("unguarded read", forbidden.Code)
	}
}
