package project

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func git(t *testing.T, dir string, args ...string) string {
	t.Helper()
	cmd := exec.Command("git", args...)
	cmd.Dir = dir
	cmd.Env = append(os.Environ(), "GIT_CONFIG_NOSYSTEM=1", "GIT_CONFIG_GLOBAL="+os.DevNull)
	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("git %v: %s %v", args, out, err)
	}
	return string(out)
}
func put(t *testing.T, dir, name, text string) {
	t.Helper()
	if err := os.WriteFile(filepath.Join(dir, name), []byte(text), 0644); err != nil {
		t.Fatal(err)
	}
}
func repo(t *testing.T) (string, *Project) {
	dir := t.TempDir()
	git(t, dir, "init", "-b", "main")
	git(t, dir, "config", "user.name", "Test")
	git(t, dir, "config", "user.email", "user@example.test")
	return dir, New(dir)
}
func change(t *testing.T, p *Project, path string, staged bool) {
	t.Helper()
	s := Selection{Path: path, Staged: staged}
	v, err := p.Preview(t.Context(), s)
	if err != nil {
		t.Fatal("preview", err)
	}
	s.Version = v.Version
	if err = p.Change(t.Context(), s); err != nil {
		t.Fatal("change", err)
	}
}
func TestIndexAndDiff(t *testing.T) {
	ctx := context.Background()
	dir, p := repo(t)
	name := "文 件[1].txt"
	put(t, dir, name, "original\n")
	put(t, dir, "keep", "other")
	v, err := p.Overview(ctx)
	if err != nil || v.Branch != "main" || len(v.Changes) != 2 || len(v.History) != 0 {
		t.Fatal(v, err)
	}
	change(t, p, name, false)
	change(t, p, name, true)
	if git(t, dir, "ls-files") != "" {
		t.Fatal("unborn unstage")
	}
	change(t, p, name, false)
	git(t, dir, "commit", "-m", "First")
	git(t, dir, "branch", "topic")
	git(t, dir, "add", "keep")
	put(t, dir, name, "staged\n")
	change(t, p, name, false)
	put(t, dir, name, "working\n")
	v, err = p.Overview(ctx)
	if err != nil || len(v.History) != 1 || len(v.Branches) != 2 || len(v.Changes) != 2 {
		t.Fatal(v, err)
	}
	s := Selection{Path: name}
	diff, err := p.Preview(ctx, s)
	if err != nil || !strings.Contains(diff.Diff, "+working") {
		t.Fatal(err, diff)
	}
	s.Version = diff.Version
	put(t, dir, name, "changed\n")
	if err = p.Change(ctx, s); !errors.Is(err, ErrConflict) {
		t.Fatal(err)
	}
	if git(t, dir, "show", ":"+name) != "staged\n" {
		t.Fatal("index changed")
	}
	change(t, p, name, true)
	if git(t, dir, "show", ":"+name) != "original\n" || git(t, dir, "show", ":keep") != "other" {
		t.Fatal("lost index entries")
	}
	if err = os.Remove(filepath.Join(dir, name)); err != nil {
		t.Fatal(err)
	}
	change(t, p, name, false)
	change(t, p, name, true)
	if _, err = os.Stat(filepath.Join(dir, name)); !os.IsNotExist(err) {
		t.Fatal("restored deleted file")
	}
}
func TestCheckoutBoundary(t *testing.T) {
	dir, p := repo(t)
	ctx := t.Context()
	put(t, dir, "empty", "")
	put(t, dir, "bin", "a\x00b")
	put(t, dir, "large", strings.Repeat("a", limit+1))
	t.Setenv("GIT_INDEX_FILE", filepath.Join(dir, "foreign"))
	if _, err := p.Preview(ctx, Selection{Path: "bin"}); err != ErrBinary {
		t.Fatal(err)
	}
	if _, err := p.Preview(ctx, Selection{Path: "large"}); err != ErrLarge {
		t.Fatal(err)
	}
	if _, err := p.Preview(ctx, Selection{Path: "../bad"}); err != ErrRestricted {
		t.Fatal(err)
	}
	s := Selection{Path: "empty"}
	v, err := p.Preview(ctx, s)
	if err != nil {
		t.Fatal(err)
	}
	s.Version = v.Version
	put(t, dir, ".git/index.lock", "busy")
	if err = p.Change(ctx, s); err != ErrBusy {
		t.Fatal(err)
	}
	if err = os.Remove(filepath.Join(dir, ".git/index.lock")); err != nil {
		t.Fatal(err)
	}
	change(t, p, "empty", false)
	if _, err = os.Stat(filepath.Join(dir, "foreign")); !os.IsNotExist(err) {
		t.Fatal("inherited index")
	}
	if err = os.Mkdir(filepath.Join(dir, "sub"), 0755); err != nil {
		t.Fatal(err)
	}
	if _, err = New(filepath.Join(dir, "sub")).Overview(ctx); err != ErrUnavailable {
		t.Fatal(err)
	}
}

func TestLinkedIndexAndStalePreview(t *testing.T) {
	dir, p := repo(t)
	put(t, dir, "x", "base")
	git(t, dir, "add", "x")
	git(t, dir, "commit", "-m", "base")
	linked := filepath.Join(t.TempDir(), "linked")
	git(t, dir, "worktree", "add", "-b", "linked", linked)
	put(t, dir, "x", "primary")
	change(t, p, "x", false)
	put(t, linked, "x", "branch")
	p = New(linked)
	change(t, p, "x", false)
	if git(t, dir, "show", ":x") != "primary" || git(t, linked, "show", ":x") != "branch" {
		t.Fatal("wrong index")
	}
	s := Selection{Path: "x", Staged: true}
	diff, err := p.Preview(t.Context(), s)
	if err != nil {
		t.Fatal(err)
	}
	s.Version = diff.Version
	put(t, linked, "x", "external")
	git(t, linked, "add", "x")
	put(t, linked, "x", "branch")
	if err = p.Change(t.Context(), s); err != ErrConflict {
		t.Fatal(err)
	}
	if git(t, linked, "show", ":x") != "external" {
		t.Fatal("overwrote staged edit")
	}
}

func TestOutputLimit(t *testing.T) {
	dir, p := repo(t)
	put(t, dir, "data", strings.Repeat("x", limit+1))
	git(t, dir, "add", "data")
	if _, err := p.git(t.Context(), "show", ":data"); err != ErrLarge {
		t.Fatal(err)
	}
}
