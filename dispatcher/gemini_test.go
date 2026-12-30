package dispatcher

import (
	"os"
	"path/filepath"
	"runtime"
	"testing"
	"time"
)

func TestGeminiDispatchStream(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("POSIX shell fixture")
	}
	dir := t.TempDir()
	executable := filepath.Join(dir, "gemini")
	script := `#!/bin/sh
set -eu
test "$1" = "--output-format"
test "$2" = "stream-json"
test "$3" = "--prompt"
test "$5" = "--model"
test "$6" = "auto"
input=$(cat)
case "$input" in *"test skill"*"test task"*) ;; *) exit 2 ;; esac
printf '%s\n' '{"type":"init","model":"auto"}' '{"type":"message","role":"assistant","content":"done","delta":true}' '{"type":"result","status":"success","stats":{"input_tokens":2,"output_tokens":1}}'
`
	if err := os.WriteFile(executable, []byte(script), 0700); err != nil {
		t.Fatal(err)
	}
	d := NewProcessDispatcher(ProcessDispatcherConfig{ProjectDir: dir, RuntimeDir: filepath.Join(dir, ".noodle"), ProviderConfigs: ProviderConfigs{Gemini: ProviderConfig{Path: dir}}})
	s, err := d.Dispatch(t.Context(), DispatchRequest{Name: "gemini-check", Provider: "gemini", Model: "auto", Prompt: "test task", SystemPrompt: "test skill", AllowPrimaryCheckout: true, WorktreePath: dir})
	if err != nil {
		t.Fatal(err)
	}
	timeout := time.After(8 * time.Second)
	reply, usage := false, false
	for {
		select {
		case e, ok := <-s.Events():
			if !ok {
				if !reply || !usage || s.Outcome().Status != StatusCompleted {
					t.Fatalf("reply %v usage %v outcome %+v", reply, usage, s.Outcome())
				}
				return
			}
			if e.Message == "text:done" {
				reply = true
			}
			if e.TokensIn == 2 && e.TokensOut == 1 {
				usage = true
			}
		case <-timeout:
			_ = s.ForceKill()
			t.Fatal("session timed out")
		}
	}
}
