package server

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/poteto/noodle/internal/projects"
	"github.com/poteto/noodle/internal/snapshot"
)

type projectStatus struct {
	projects.Record
	Current        bool   `json:"current"`
	Running        bool   `json:"running"`
	LoopState      string `json:"loop_state,omitempty"`
	Active         int    `json:"active"`
	Orders         int    `json:"orders"`
	PendingReviews int    `json:"pending_reviews"`
}

var projectClient = &http.Client{
	Timeout: 1500 * time.Millisecond,
	CheckRedirect: func(_ *http.Request, _ []*http.Request) error {
		return http.ErrUseLastResponse
	},
}

func requireProjectAccess(w http.ResponseWriter, r *http.Request) bool {
	w.Header().Set("Cache-Control", "no-store")
	if !allowLocalProjectRequest(r) {
		http.Error(w, "forbidden", http.StatusForbidden)
		return false
	}
	return true
}

func (s *Server) selfProjectStatus() (projectStatus, error) {
	record, err := s.projects.Resolve(s.projectDir)
	if err != nil {
		return projectStatus{}, err
	}
	state := s.provider.State()
	snap, err := snapshot.LoadSnapshot(s.runtimeDir, s.now(), state)
	if err != nil {
		return projectStatus{}, err
	}
	return projectStatus{
		Record: record, Current: true, Running: true, LoopState: snap.LoopState,
		Active: len(snap.Active), Orders: visibleOrderCount(snap), PendingReviews: snap.PendingReviewCount,
	}, nil
}

// Mirror the sidebar's orderVisibility rules for scheduler-only orders.
func visibleOrderCount(snap snapshot.Snapshot) int {
	hasScheduler, bootstrapping := false, false
	for _, session := range snap.Sessions {
		if strings.EqualFold(strings.TrimSpace(session.TaskKey), "schedule") {
			hasScheduler = true
		}
		if strings.HasPrefix(strings.ToLower(session.ID), "bootstrap-schedule") && session.Status == "running" {
			bootstrapping = true
		}
	}
	if bootstrapping || (snap.LoopState == "running" && !hasScheduler) {
		return len(snap.Orders)
	}
	count := 0
	for _, order := range snap.Orders {
		internal := len(order.Stages) > 0
		for _, stage := range order.Stages {
			if !strings.EqualFold(strings.TrimSpace(stage.TaskKey), "schedule") {
				internal = false
				break
			}
		}
		if !internal {
			count++
		}
	}
	return count
}

func (s *Server) handleProjectSelf(w http.ResponseWriter, r *http.Request) {
	if !requireProjectAccess(w, r) {
		return
	}
	status, err := s.selfProjectStatus()
	if err != nil {
		http.Error(w, "project status unavailable", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, status)
}

func validProjectURL(raw string) bool {
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "http" || u.Port() == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || u.Path != "" {
		return false
	}
	if u.Hostname() == "localhost" {
		return true
	}
	ip := net.ParseIP(u.Hostname())
	return ip != nil && ip.IsLoopback()
}

func fetchProjectStatus(rawURL, id string) (projectStatus, error) {
	if !validProjectURL(rawURL) {
		return projectStatus{}, fmt.Errorf("project address unavailable")
	}
	req, err := http.NewRequest(http.MethodGet, rawURL+"/api/projects/self", nil)
	if err != nil {
		return projectStatus{}, err
	}
	req.Header.Set("X-Noodle-Project", "1")
	res, err := projectClient.Do(req)
	if err != nil {
		return projectStatus{}, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return projectStatus{}, fmt.Errorf("project server unavailable")
	}
	var status projectStatus
	if err := json.NewDecoder(res.Body).Decode(&status); err != nil || status.ID != id {
		return projectStatus{}, fmt.Errorf("project identity mismatch")
	}
	return status, nil
}

func (s *Server) projectList() ([]projectStatus, error) {
	records, err := s.projects.List()
	if err != nil {
		return nil, err
	}
	self, selfErr := s.projects.Resolve(s.projectDir)
	if selfErr == nil {
		found := false
		for _, record := range records {
			found = found || record.ID == self.ID
		}
		if !found {
			records = append(records, self)
		}
	}
	result := make([]projectStatus, len(records))
	var wg sync.WaitGroup
	slots := make(chan struct{}, 8)
	for i, record := range records {
		result[i] = projectStatus{Record: record}
		if selfErr == nil && record.ID == self.ID {
			status, err := s.selfProjectStatus()
			if err == nil {
				status.URL = record.URL
				result[i] = status
			}
			continue
		}
		if record.URL == "" {
			continue
		}
		slots <- struct{}{}
		wg.Add(1)
		go func() {
			defer wg.Done()
			defer func() { <-slots }()
			status, err := fetchProjectStatus(record.URL, record.ID)
			if err == nil {
				status.Record = record
				status.Current = false
				result[i] = status
			}
		}()
	}
	wg.Wait()
	return result, nil
}

func (s *Server) handleProjects(w http.ResponseWriter, r *http.Request) {
	if !requireProjectAccess(w, r) {
		return
	}
	statuses, err := s.projectList()
	if err != nil {
		http.Error(w, "project catalog unavailable", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, statuses)
}

func (s *Server) handleAddProject(w http.ResponseWriter, r *http.Request) {
	if !requireProjectAccess(w, r) {
		return
	}
	var input struct {
		Path string `json:"path"`
	}
	if !decodeProject(w, r, &input) {
		return
	}
	if !filepath.IsAbs(input.Path) {
		http.Error(w, "absolute folder path required", http.StatusBadRequest)
		return
	}
	record, err := s.projects.Resolve(input.Path)
	if err != nil {
		http.Error(w, "project path unavailable", http.StatusBadRequest)
		return
	}
	records, err := s.projects.List()
	if err != nil {
		http.Error(w, "project catalog unavailable", http.StatusInternalServerError)
		return
	}
	for _, existing := range records {
		if existing.ID == record.ID {
			writeJSON(w, http.StatusOK, existing)
			return
		}
	}
	record, err = s.projects.Put(record.Path, "")
	if err != nil {
		http.Error(w, "project catalog unavailable", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusCreated, record)
}

func (s *Server) handleRemoveProject(w http.ResponseWriter, r *http.Request) {
	if !requireProjectAccess(w, r) {
		return
	}
	id := r.PathValue("id")
	self, err := s.projects.Resolve(s.projectDir)
	if err == nil && self.ID == id {
		http.Error(w, "current project is running", http.StatusConflict)
		return
	}
	if err := s.projects.Remove(id); err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

type targetAction struct {
	ID     string `json:"id"`
	Action string `json:"action"`
}

// Check the selected project on receipt. The port may have been reused
// between the initial identity probe and this POST.
func (s *Server) handleSelfControl(w http.ResponseWriter, r *http.Request) {
	if !requireProjectAccess(w, r) {
		return
	}
	var input targetAction
	if !decodeProject(w, r, &input) {
		return
	}
	self, err := s.projects.Resolve(s.projectDir)
	if err != nil || input.ID != self.ID {
		http.Error(w, "project identity mismatch", http.StatusConflict)
		return
	}
	s.applyProjectAction(w, input.Action)
}

func (s *Server) applyProjectAction(w http.ResponseWriter, action string) {
	if action != "pause" && action != "resume" {
		http.Error(w, "unsupported project action", http.StatusBadRequest)
		return
	}
	ack, err := s.processControl(controlRequest{Action: action})
	if err != nil {
		http.Error(w, "project control failed", http.StatusBadRequest)
		return
	}
	writeJSON(w, http.StatusOK, ack)
}

func (s *Server) handleProjectControl(w http.ResponseWriter, r *http.Request) {
	if !requireProjectAccess(w, r) {
		return
	}
	var input struct {
		Action string `json:"action"`
	}
	if !decodeProject(w, r, &input) {
		return
	}
	if input.Action != "pause" && input.Action != "resume" {
		http.Error(w, "unsupported project action", http.StatusBadRequest)
		return
	}
	id := r.PathValue("id")
	self, err := s.projects.Resolve(s.projectDir)
	if err == nil && id == self.ID {
		s.applyProjectAction(w, input.Action)
		return
	}
	records, err := s.projects.List()
	if err != nil {
		http.Error(w, "project catalog unavailable", http.StatusInternalServerError)
		return
	}
	for _, record := range records {
		if record.ID != id {
			continue
		}
		if _, err := fetchProjectStatus(record.URL, id); err != nil {
			http.Error(w, "project is offline", http.StatusConflict)
			return
		}
		body, err := json.Marshal(targetAction{ID: id, Action: input.Action})
		if err != nil {
			http.Error(w, "project control failed", http.StatusBadRequest)
			return
		}
		req, err := http.NewRequestWithContext(r.Context(), http.MethodPost, record.URL+"/api/projects/self/control", bytes.NewReader(body))
		if err != nil {
			http.Error(w, "project is offline", http.StatusConflict)
			return
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-Noodle-Project", "1")
		req.Header.Set("Origin", record.URL)
		res, err := projectClient.Do(req)
		if err != nil {
			http.Error(w, "project is offline", http.StatusConflict)
			return
		}
		defer res.Body.Close()
		if res.StatusCode == http.StatusConflict {
			http.Error(w, "project identity mismatch", http.StatusConflict)
			return
		}
		if res.StatusCode != http.StatusOK {
			http.Error(w, "project control failed", http.StatusBadGateway)
			return
		}
		var ack any
		if err := json.NewDecoder(res.Body).Decode(&ack); err != nil {
			http.Error(w, "project control failed", http.StatusBadGateway)
			return
		}
		writeJSON(w, http.StatusOK, ack)
		return
	}
	http.Error(w, "project not found", http.StatusNotFound)
}
