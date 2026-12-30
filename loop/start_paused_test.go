package loop

import (
	"context"
	"github.com/poteto/noodle/config"
	"testing"
)

func TestStartPausedDoesNotDispatch(t *testing.T) {
	l := New(t.TempDir(), "noodle", config.DefaultConfig(), Dependencies{StartPaused: true, Registry: testLoopRegistry(), Mise: &fakeMise{}})
	defer l.Shutdown()
	if err := l.Cycle(context.Background()); err != nil {
		t.Fatal(err)
	}
	if got := l.State(); got.Status != "paused" || len(got.ActiveCooks) != 0 {
		t.Fatalf("unexpected initial state: %+v", got)
	}
}
