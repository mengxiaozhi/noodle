package project

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestEditor(t *testing.T) {
	dir, p := repo(t)
	ctx := t.Context()
	put(t, dir, ".gitignore", "ignored\n")
	put(t, dir, "ignored", "private")
	put(t, dir, "hello.go", "package foo\r\n")
	put(t, dir, ".env", "private")
	put(t, dir, "bin", "\x00")
	outer := t.TempDir()
	put(t, outer, "private", "do not edit")
	if err := os.Symlink(outer, filepath.Join(dir, "link")); err != nil {
		t.Log(err)
	}
	files, err := p.Files(ctx)
	if err != nil || strings.Join(files, "|") != ".gitignore|bin|hello.go" {
		t.Fatal(files, err)
	}
	for _, name := range []string{"link/private", "../private", "ignored", ".env", ".git/config", "bin", "/etc/hosts", "."} {
		if _, err = p.Read(ctx, name); err == nil {
			t.Fatalf("read %q", name)
		}
		if _, err = p.Save(ctx, Document{Path: name}); err == nil {
			t.Fatalf("wrote %q", name)
		}
	}
	doc, err := p.Read(ctx, "hello.go")
	if err != nil || doc.Content != "package foo\r\n" {
		t.Fatal(doc, err)
	}
	doc.Content = "package green\r\n"
	next, err := p.Save(ctx, doc)
	if err != nil || next.Version == doc.Version {
		t.Fatal(next, err)
	}
	got, err := p.Read(ctx, doc.Path)
	if err != nil || got != next {
		t.Fatal(got, err)
	}
	put(t, dir, doc.Path, "outside edit")
	if _, err = p.Save(ctx, next); err != ErrConflict {
		t.Fatal(err)
	}
	if out, _ := os.ReadFile(filepath.Join(dir, doc.Path)); string(out) != "outside edit" {
		t.Fatal("external edit lost")
	}
}
