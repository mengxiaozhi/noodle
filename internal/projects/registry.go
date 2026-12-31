// Package projects stores the local catalog of Noodle projects. Each project
// has its own record so unrelated running instances never rewrite one file.
package projects

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

type Record struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Path string `json:"path"`
	URL  string `json:"url,omitempty"`
}

type Registry struct{ Dir string }

func Default() (Registry, error) {
	if dir := os.Getenv("NOODLE_PROJECTS_DIR"); dir != "" {
		return Registry{Dir: dir}, nil
	}
	base, err := os.UserConfigDir()
	if err != nil {
		return Registry{}, fmt.Errorf("locate user config: %w", err)
	}
	return Registry{Dir: filepath.Join(base, "noodle", "projects")}, nil
}

func Identity(path string) (Record, error) {
	if strings.TrimSpace(path) == "" {
		return Record{}, fmt.Errorf("project path missing")
	}
	abs, err := filepath.Abs(path)
	if err != nil {
		return Record{}, fmt.Errorf("resolve project path: %w", err)
	}
	path, err = filepath.EvalSymlinks(abs)
	if err != nil {
		return Record{}, fmt.Errorf("project path unavailable: %w", err)
	}
	info, err := os.Stat(path)
	if err != nil {
		return Record{}, fmt.Errorf("project path unavailable: %w", err)
	}
	if !info.IsDir() {
		return Record{}, fmt.Errorf("project path is not a directory")
	}
	hash := sha256.Sum256([]byte(path))
	return Record{ID: hex.EncodeToString(hash[:12]), Name: filepath.Base(path), Path: path}, nil
}

// Resolve aliases through file identity, including case variants on volumes
// where EvalSymlinks retains the spelling supplied by the caller.
func (r Registry) Resolve(path string) (Record, error) {
	record, err := Identity(path)
	if err != nil {
		return Record{}, err
	}
	items, err := r.List()
	if err != nil {
		return Record{}, err
	}
	info, err := os.Stat(record.Path)
	if err != nil {
		return Record{}, err
	}
	for _, item := range items {
		if item.ID == record.ID {
			return item, nil
		}
		old, err := os.Stat(item.Path)
		if err == nil && os.SameFile(old, info) {
			return item, nil
		}
	}
	return record, nil
}

func (r Registry) Put(path, url string) (Record, error) {
	record, err := r.Resolve(path)
	if err != nil {
		return Record{}, err
	}
	if url == "" && record.URL != "" {
		return record, nil
	}
	record.URL = url
	if err := os.MkdirAll(r.Dir, 0o700); err != nil {
		return Record{}, fmt.Errorf("create projects directory: %w", err)
	}
	data, err := json.Marshal(record)
	if err != nil {
		return Record{}, err
	}
	f, err := os.CreateTemp(r.Dir, ".project-*")
	if err != nil {
		return Record{}, fmt.Errorf("write project record: %w", err)
	}
	defer os.Remove(f.Name())
	if err := f.Chmod(0o600); err != nil {
		f.Close()
		return Record{}, err
	}
	if _, err := f.Write(data); err != nil {
		f.Close()
		return Record{}, err
	}
	if err := f.Close(); err != nil {
		return Record{}, err
	}
	if err := os.Rename(f.Name(), filepath.Join(r.Dir, record.ID+".json")); err != nil {
		return Record{}, fmt.Errorf("save project record: %w", err)
	}
	return record, nil
}

func (r Registry) List() ([]Record, error) {
	if r.Dir == "" {
		return nil, fmt.Errorf("project catalog unavailable")
	}
	entries, err := os.ReadDir(r.Dir)
	if os.IsNotExist(err) {
		return []Record{}, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read projects directory: %w", err)
	}
	records := make([]Record, 0, len(entries))
	for _, entry := range entries {
		if !entry.Type().IsRegular() || filepath.Ext(entry.Name()) != ".json" {
			continue
		}
		data, err := os.ReadFile(filepath.Join(r.Dir, entry.Name()))
		if err != nil {
			return nil, fmt.Errorf("read project record: %w", err)
		}
		var record Record
		if err := json.Unmarshal(data, &record); err != nil || record.ID+".json" != entry.Name() {
			return nil, fmt.Errorf("invalid project record %s", entry.Name())
		}
		records = append(records, record)
	}
	sort.Slice(records, func(i, j int) bool { return records[i].Name < records[j].Name })
	return records, nil
}

func (r Registry) Remove(id string) error {
	if len(id) != 24 {
		return fmt.Errorf("project not found")
	}
	for _, c := range id {
		if !strings.ContainsRune("0123456789abcdef", c) {
			return fmt.Errorf("project not found")
		}
	}
	if err := os.Remove(filepath.Join(r.Dir, id+".json")); err != nil {
		if os.IsNotExist(err) {
			return fmt.Errorf("project not found")
		}
		return err
	}
	return nil
}
