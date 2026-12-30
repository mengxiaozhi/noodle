package server

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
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
