package server

import (
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/poteto/noodle/internal/projects"
	"github.com/poteto/noodle/internal/snapshot"
	"github.com/poteto/noodle/loop"
)

// Route both local servers in process, without binding a network listener.
type projectTransport map[string]http.Handler

func (p projectTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	h := p[req.URL.Host]
	if h == nil {
		return nil, fmt.Errorf("project server offline")
	}
	var port int
	if _, err := fmt.Sscanf(req.URL.Port(), "%d", &port); err != nil {
		return nil, err
	}
	ctx := context.WithValue(req.Context(), http.LocalAddrContextKey, &net.TCPAddr{IP: net.IPv4(127, 0, 0, 1), Port: port})
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req.WithContext(ctx))
	return w.Result(), nil
}

func requestProject(t *testing.T, base, method, path, body string) *http.Response {
	t.Helper()
	req, err := http.NewRequest(method, base+path, strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("X-Noodle-Project", "1")
	if method != http.MethodGet {
		req.Header.Set("Origin", base)
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := projectClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	return res
}

func TestProjectsAcrossRunningServers(t *testing.T) {
	root := t.TempDir()
	registry := projects.Registry{Dir: filepath.Join(root, "catalog")}
	transport := projectTransport{}
	old := projectClient
	projectClient = &http.Client{Transport: transport}
	defer func() { projectClient = old }()
	add := func(name, url string) (string, string) {
		path := filepath.Join(root, name)
		runtime := filepath.Join(path, ".noodle")
		if err := os.MkdirAll(runtime, 0o755); err != nil {
			t.Fatal(err)
		}
		s := New(Options{ProjectDir: path, ProjectsDir: registry.Dir, RuntimeDir: runtime, LoopStateProvider: &staticProvider{state: loop.LoopState{Status: "running"}}})
		transport[strings.TrimPrefix(url, "http://")] = s.httpServer.Handler
		record, err := registry.Put(path, url)
		if err != nil {
			t.Fatal(err)
		}
		return record.ID, runtime
	}
	firstURL, secondURL := "http://localhost:3001", "http://localhost:3002"
	firstID, firstRuntime := add("first", firstURL)
	secondID, secondRuntime := add("second", secondURL)

	res := requestProject(t, firstURL, http.MethodGet, "/api/projects", "")
	var list []projectStatus
	if res.StatusCode != http.StatusOK || json.NewDecoder(res.Body).Decode(&list) != nil || len(list) != 2 {
		t.Fatalf("list response = %d, %+v", res.StatusCode, list)
	}
	res.Body.Close()
	for _, item := range list {
		if !item.Running || item.Current != (item.ID == firstID) {
			t.Fatalf("incorrect status: %+v", item)
		}
	}
	res = requestProject(t, firstURL, http.MethodPost, "/api/projects/"+secondID+"/control", `{"action":"pause"}`)
	res.Body.Close()
	if res.StatusCode != http.StatusOK {
		t.Fatalf("control = %d", res.StatusCode)
	}
	if _, err := os.Stat(filepath.Join(secondRuntime, "control.ndjson")); err != nil {
		t.Fatalf("remote control missing: %v", err)
	}
	if _, err := os.Stat(filepath.Join(firstRuntime, "control.ndjson")); !os.IsNotExist(err) {
		t.Fatalf("control reached wrong project: %v", err)
	}

	// Replace the target listener after the probe. It must reject an action
	// for the previous owner even if both servers are legitimate projects.
	original := transport["localhost:3002"]
	transport["localhost:3002"] = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			original.ServeHTTP(w, r)
			return
		}
		transport["localhost:3001"].ServeHTTP(w, r)
	})
	res = requestProject(t, firstURL, http.MethodPost, "/api/projects/"+secondID+"/control", `{"action":"resume"}`)
	res.Body.Close()
	if res.StatusCode != http.StatusConflict {
		t.Fatalf("mismatched receiver = %d", res.StatusCode)
	}
	if _, err := os.Stat(filepath.Join(firstRuntime, "control.ndjson")); !os.IsNotExist(err) {
		t.Fatalf("wrong project received command: %v", err)
	}
	delete(transport, "localhost:3002")
	res = requestProject(t, firstURL, http.MethodGet, "/api/projects", "")
	list = nil
	if err := json.NewDecoder(res.Body).Decode(&list); err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	for _, item := range list {
		if item.ID == secondID && item.Running {
			t.Fatalf("stale server shown online: %+v", item)
		}
	}
	res = requestProject(t, firstURL, http.MethodPost, "/api/projects/"+secondID+"/control", `{"action":"resume"}`)
	res.Body.Close()
	if res.StatusCode != http.StatusConflict {
		t.Fatalf("offline control = %d", res.StatusCode)
	}
	res = requestProject(t, firstURL, http.MethodDelete, "/api/projects/"+secondID, "")
	res.Body.Close()
	if res.StatusCode != http.StatusNoContent {
		t.Fatalf("remove = %d", res.StatusCode)
	}
}

func TestProjectsAccessAndAdd(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "current")
	if err := os.Mkdir(path, 0o755); err != nil {
		t.Fatal(err)
	}
	s := New(Options{ProjectDir: path, ProjectsDir: filepath.Join(root, "catalog"), RuntimeDir: filepath.Join(root, "runtime"), LoopStateProvider: &staticProvider{state: loop.LoopState{Status: "running"}}})
	transport := projectTransport{"localhost:3003": s.httpServer.Handler}
	old := projectClient
	projectClient = &http.Client{Transport: transport}
	defer func() { projectClient = old }()
	base := "http://localhost:3003"
	req, _ := http.NewRequest(http.MethodGet, base+"/api/projects", nil)
	res, err := projectClient.Do(req)
	if err != nil || res.StatusCode != http.StatusForbidden {
		t.Fatalf("unguarded list: %v, %v", res, err)
	}
	res.Body.Close()
	req, _ = http.NewRequest(http.MethodGet, base+"/api/projects", nil)
	req.Header.Set("X-Noodle-Project", "1")
	req.Header.Set("Origin", "http://localhost:5173")
	res, err = projectClient.Do(req)
	if err != nil || res.StatusCode != http.StatusForbidden || res.Header.Get("Access-Control-Allow-Origin") != "" {
		t.Fatalf("cross-origin catalog access: %v, %v", res, err)
	}
	res.Body.Close()
	other := filepath.Join(root, "other")
	if err := os.Mkdir(other, 0o755); err != nil {
		t.Fatal(err)
	}
	res = requestProject(t, base, http.MethodPost, "/api/projects", projectPathBody(t, other))
	res.Body.Close()
	if res.StatusCode != http.StatusCreated {
		t.Fatalf("add = %d", res.StatusCode)
	}
	res = requestProject(t, base, http.MethodPost, "/api/projects", projectPathBody(t, other))
	res.Body.Close()
	if res.StatusCode != http.StatusOK {
		t.Fatalf("duplicate add = %d", res.StatusCode)
	}
	res = requestProject(t, base, http.MethodPost, "/api/projects", projectPathBody(t, filepath.Join(root, "missing")))
	res.Body.Close()
	if res.StatusCode != http.StatusBadRequest {
		t.Fatalf("missing path = %d", res.StatusCode)
	}
}

func projectPathBody(t *testing.T, path string) string {
	t.Helper()
	data, err := json.Marshal(map[string]string{"path": path})
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

func TestProjectOrderCounts(t *testing.T) {
	s := snapshot.Snapshot{LoopState: "paused", Orders: []snapshot.Order{
		{Stages: []snapshot.Stage{{TaskKey: "Schedule "}}},
		{Stages: []snapshot.Stage{{TaskKey: "execute"}}},
	}}
	if got := visibleOrderCount(s); got != 1 {
		t.Fatalf("paused: %d", got)
	}
	s.LoopState = "running"
	if got := visibleOrderCount(s); got != 2 {
		t.Fatalf("initializing: %d", got)
	}
	s.Sessions = []snapshot.Session{{ID: "scheduler", TaskKey: "schedule"}}
	if got := visibleOrderCount(s); got != 1 {
		t.Fatalf("scheduler present: %d", got)
	}
	s.Sessions = append(s.Sessions, snapshot.Session{ID: "bootstrap-schedule-example", Status: "running"})
	if got := visibleOrderCount(s); got != 2 {
		t.Fatalf("bootstrap running: %d", got)
	}
}
