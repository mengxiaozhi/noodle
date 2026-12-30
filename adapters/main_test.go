package main

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestFocusedSync(t *testing.T) {
	path := filepath.Join(t.TempDir(), "todos.md")
	if err := os.WriteFile(path, []byte("## UI\n100. [ ] Other\n120. [ ] Git\n121. [ ] IDE\n"), 0600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("NOODLE_TODOS_FILE", path)
	var buf bytes.Buffer
	t.Setenv("NOODLE_TODO_IDS", "121, 120")
	if err := backlogSync(&buf); err != nil {
		t.Fatal(err)
	}
	lines := strings.Split(strings.TrimSpace(buf.String()), "\n")
	if len(lines) != 2 || !strings.Contains(lines[0], `"id":"120"`) || !strings.Contains(lines[1], `"id":"121"`) {
		t.Fatal(lines)
	}
	buf.Reset()
	t.Setenv("NOODLE_TODO_IDS", "120,bad")
	if err := backlogSync(&buf); err == nil || buf.Len() != 0 {
		t.Fatal("invalid selection leaked backlog")
	}
	t.Setenv("NOODLE_TODO_IDS", "")
	if err := backlogSync(&buf); err != nil || strings.Count(buf.String(), "\n") != 3 {
		t.Fatal("unfiltered sync lost items", err)
	}
}
