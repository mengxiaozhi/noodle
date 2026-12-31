package project

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestConfigDocumentLifecycle(t *testing.T) {
	dir, p := repo(t)
	ctx := t.Context()
	doc, err := p.ReadConfig(ctx)
	if err != nil || doc.Content != "" || doc.Version == "" {
		t.Fatal(doc, err)
	}
	doc.Content = "mode = \"manual\"\n\n[routing.defaults]\nprovider = \"codex\"\nmodel = \"gpt-6\"\n"
	saved, err := p.SaveConfig(ctx, doc)
	if err != nil || saved.Version == doc.Version {
		t.Fatal(saved, err)
	}
	read, err := p.ReadConfig(ctx)
	if err != nil || read != saved {
		t.Fatal(read, err)
	}
	if _, err := p.SaveConfig(ctx, doc); !errors.Is(err, ErrConflict) {
		t.Fatalf("stale save: %v", err)
	}
	read.Content = "[routing.defaults\n"
	if _, err := p.SaveConfig(ctx, read); err == nil || !strings.Contains(err.Error(), "parse") {
		t.Fatalf("invalid TOML: %v", err)
	}
	read.Content = "mode = \"manual\"\n[concurrency]\nmax_concurrency = 0\n"
	if _, err := p.SaveConfig(ctx, read); err == nil || !strings.Contains(err.Error(), "invalid") {
		t.Fatalf("normalized config saved: %v", err)
	}
	put(t, dir, configFile, "mode = \"auto\"\n")
	if _, err := p.SaveConfig(ctx, saved); !errors.Is(err, ErrConflict) {
		t.Fatalf("external edit overwritten: %v", err)
	}
}

func TestConfigDocumentRejectsSymlink(t *testing.T) {
	dir, p := repo(t)
	outside := filepath.Join(t.TempDir(), "outside.toml")
	if err := os.WriteFile(outside, []byte("mode = \"manual\""), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(outside, filepath.Join(dir, configFile)); err != nil {
		t.Skip(err)
	}
	if _, err := p.ReadConfig(t.Context()); !errors.Is(err, ErrRestricted) {
		t.Fatalf("symlink read: %v", err)
	}
}

func TestStaleEmptyConfigAfterDeletion(t *testing.T) {
	dir, p := repo(t)
	path := filepath.Join(dir, configFile)
	if err := os.WriteFile(path, nil, 0600); err != nil {
		t.Fatal(err)
	}
	doc, err := p.ReadConfig(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}
	doc.Content = "mode = \"manual\"\n"
	if _, err = p.SaveConfig(t.Context(), doc); !errors.Is(err, ErrConflict) {
		t.Fatal(err)
	}
	if _, err = os.Stat(path); !os.IsNotExist(err) {
		t.Fatal("stale save recreated configuration")
	}
}

func TestConfigProblems(t *testing.T) {
	doc := ConfigDocument{Content: "[concurrency]\nmax_concurrency = 0\n"}
	_, problems, err := doc.Settings()
	if err != nil || len(problems) != 1 || problems[0] != "concurrency.max_concurrency" {
		t.Fatal(problems, err)
	}
}
