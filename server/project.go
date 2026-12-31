package server

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"strings"
	"time"

	"github.com/poteto/noodle/config"
	"github.com/poteto/noodle/internal/project"
)

// Project file operations are local to the embedded app, outside dev CORS.
func projectHandler(dir string, other http.Handler) http.Handler {
	p := project.New(dir)
	api := http.NewServeMux()
	api.HandleFunc("GET /api/project/config", func(w http.ResponseWriter, r *http.Request) {
		d, err := p.ReadConfig(r.Context())
		if err != nil {
			projectResult(w, nil, err)
			return
		}
		cfg, problems, err := d.Settings()
		if err != nil {
			projectResult(w, nil, err)
			return
		}
		writeJSON(w, http.StatusOK, struct {
			project.ConfigDocument
			Settings config.Config `json:"settings"`
			Problems []string      `json:"problems"`
		}{d, cfg, problems})
	})
	api.HandleFunc("POST /api/project/config", func(w http.ResponseWriter, r *http.Request) {
		var d project.ConfigDocument
		if !decodeProject(w, r, &d) {
			return
		}
		v, err := p.SaveConfig(r.Context(), d)
		projectResult(w, v, err)
	})
	api.HandleFunc("GET /api/project/git", func(w http.ResponseWriter, r *http.Request) {
		v, err := p.Overview(r.Context())
		projectResult(w, v, err)
	})
	api.HandleFunc("GET /api/project/diff", func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		v, err := p.Preview(r.Context(), project.Selection{Path: q.Get("path"), Staged: q.Get("staged") == "true"})
		projectResult(w, v, err)
	})
	api.HandleFunc("POST /api/project/index", func(w http.ResponseWriter, r *http.Request) {
		var s project.Selection
		if !decodeProject(w, r, &s) {
			return
		}
		projectResult(w, true, p.Change(r.Context(), s))
	})
	api.HandleFunc("GET /api/project/files", func(w http.ResponseWriter, r *http.Request) {
		v, err := p.Files(r.Context())
		projectResult(w, v, err)
	})
	api.HandleFunc("GET /api/project/file", func(w http.ResponseWriter, r *http.Request) {
		v, err := p.Read(r.Context(), r.URL.Query().Get("path"))
		projectResult(w, v, err)
	})
	api.HandleFunc("POST /api/project/file", func(w http.ResponseWriter, r *http.Request) {
		var d project.Document
		if !decodeProject(w, r, &d) {
			return
		}
		v, err := p.Save(r.Context(), d)
		projectResult(w, v, err)
	})
	outer := http.NewServeMux()
	outer.Handle("/", other)
	outer.HandleFunc("/api/project/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if !allowLocalProjectRequest(r) {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
		defer cancel()
		api.ServeHTTP(w, r.WithContext(ctx))
	})
	return outer
}

func allowLocalProjectRequest(r *http.Request) bool {
	addr, ok := r.Context().Value(http.LocalAddrContextKey).(*net.TCPAddr)
	if !ok || !addr.IP.IsLoopback() || r.Header.Get("X-Noodle-Project") != "1" {
		return false
	}
	_, port, _ := net.SplitHostPort(addr.String())
	origin := r.Header.Get("Origin")
	if (r.Host != addr.String() && r.Host != "localhost:"+port) ||
		((origin != "" || r.Method != http.MethodGet) && origin != "http://"+r.Host) ||
		(r.Header.Get("Sec-Fetch-Site") != "" && r.Header.Get("Sec-Fetch-Site") != "same-origin") {
		return false
	}
	return true
}

func decodeProject(w http.ResponseWriter, r *http.Request, v any) bool {
	d := json.NewDecoder(http.MaxBytesReader(w, r.Body, 7<<20))
	d.DisallowUnknownFields()
	if strings.Split(r.Header.Get("Content-Type"), ";")[0] != "application/json" || d.Decode(v) != nil || d.Decode(new(any)) != io.EOF {
		http.Error(w, "invalid", http.StatusBadRequest)
		return false
	}
	return true
}

func projectResult(w http.ResponseWriter, v any, err error) {
	if err == nil {
		writeJSON(w, http.StatusOK, v)
		return
	}
	code := http.StatusUnprocessableEntity
	switch {
	case errors.Is(err, project.ErrBusy), errors.Is(err, project.ErrConflict):
		code = http.StatusConflict
	case errors.Is(err, project.ErrRestricted):
		code = http.StatusForbidden
	case errors.Is(err, project.ErrInvalidConfig), errors.Is(err, project.ErrBinary), errors.Is(err, project.ErrLarge), errors.Is(err, project.ErrUnavailable):
	default:
		http.Error(w, "unavailable", code)
		return
	}
	http.Error(w, err.Error(), code)
}
