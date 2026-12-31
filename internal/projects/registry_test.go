package projects

import (
	"os"
	"path/filepath"
	"testing"
)

func TestRegistryLifecycle(t *testing.T) {
	root := t.TempDir()
	project := filepath.Join(root, "alpha")
	if err := os.Mkdir(project, 0o755); err != nil {
		t.Fatal(err)
	}
	registry := Registry{Dir: filepath.Join(root, "catalog")}
	first, err := registry.Put(project, "http://localhost:3000")
	if err != nil {
		t.Fatal(err)
	}
	link := filepath.Join(root, "link")
	if err := os.Symlink(project, link); err != nil {
		t.Fatal(err)
	}
	alias, err := Identity(link)
	if err != nil || alias.ID != first.ID {
		t.Fatalf("symlink identity = %+v, %v", alias, err)
	}
	items, err := registry.List()
	if err != nil || len(items) != 1 || items[0].URL != first.URL {
		t.Fatalf("unexpected catalog: %+v, %v", items, err)
	}
	newURL := "http://localhost:4000"
	if _, err := registry.Put(project, newURL); err != nil {
		t.Fatal(err)
	}
	items, err = registry.List()
	if err != nil || len(items) != 1 || items[0].URL != newURL {
		t.Fatalf("new server address was not recorded: %+v, %v", items, err)
	}
	if err := registry.Remove(first.ID); err != nil {
		t.Fatal(err)
	}
	items, err = registry.List()
	if err != nil || len(items) != 0 {
		t.Fatalf("record was not removed: %+v, %v", items, err)
	}
}

func TestIdentityRejectsMissingDirectory(t *testing.T) {
	if _, err := Identity(filepath.Join(t.TempDir(), "missing")); err == nil {
		t.Fatal("missing directory accepted")
	}
}

func TestReaddingProjectPreservesLiveAddress(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "Alpha")
	if err := os.Mkdir(path, 0700); err != nil {
		t.Fatal(err)
	}
	r := Registry{Dir: filepath.Join(root, "catalog")}
	first, err := r.Put(path, "http://localhost:3013")
	if err != nil {
		t.Fatal(err)
	}
	alias := filepath.Join(root, "alpha")
	if _, err := os.Stat(alias); os.IsNotExist(err) {
		if err := os.Symlink(path, alias); err != nil {
			t.Skip(err)
		}
	}
	second, err := r.Put(alias, "")
	if err != nil || first != second {
		t.Fatalf("alias: %+v %v", second, err)
	}
	entries, err := r.List()
	if err != nil || len(entries) != 1 || entries[0] != first {
		t.Fatalf("catalog: %+v %v", entries, err)
	}
}
