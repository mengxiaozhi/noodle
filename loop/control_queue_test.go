package loop

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestControlAppendDuringConsumption(t *testing.T) {
	l := newControlTestLoop(t, &fakeWorktree{}, newMockRuntime())
	defer l.Shutdown()
	if err := AppendControlCommand(l.runtimeDir, ControlCommand{ID: "first", Action: "pause"}); err != nil {
		t.Fatal(err)
	}
	written := make(chan error, 1)
	l.TestControlAckBarrier = func() {
		go func() { written <- AppendControlCommand(l.runtimeDir, ControlCommand{ID: "second", Action: "resume"}) }()
		select {
		case err := <-written:
			t.Fatalf("append completed before queue was cleared: %v", err)
		case <-time.After(50 * time.Millisecond):
		}
	}
	if err := l.processControlCommands(); err != nil {
		t.Fatal(err)
	}
	l.TestControlAckBarrier = nil
	if err := <-written; err != nil {
		t.Fatal(err)
	}
	if err := l.processControlCommands(); err != nil {
		t.Fatal(err)
	}
	if l.state != StateRunning || l.cmds.lastAppliedSeq != 2 {
		t.Fatalf("state %q after %d commands", l.state, l.cmds.lastAppliedSeq)
	}
}

func TestEmptyControlQueueDoesNotTriggerWrite(t *testing.T) {
	l := newControlTestLoop(t, &fakeWorktree{}, newMockRuntime())
	defer l.Shutdown()
	path := filepath.Join(l.runtimeDir, "control.ndjson")
	if err := os.WriteFile(path, nil, 0644); err != nil {
		t.Fatal(err)
	}
	old := time.Unix(1700000000, 0)
	if err := os.Chtimes(path, old, old); err != nil {
		t.Fatal(err)
	}
	if err := l.processControlCommands(); err != nil {
		t.Fatal(err)
	}
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	if !info.ModTime().Equal(old) {
		t.Fatal("empty control queue was rewritten")
	}
}
