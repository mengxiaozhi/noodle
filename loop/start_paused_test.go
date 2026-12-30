package loop

import (
	"context"
	"testing"

	"github.com/poteto/noodle/config"
)

func TestStartPausedDoesNotDispatch(t *testing.T) {
	builder := &fakeMise{}
	l := New(t.TempDir(), "noodle", config.DefaultConfig(), Dependencies{StartPaused: true, Registry: testLoopRegistry(), Mise: builder})
	defer l.Shutdown()
	if err := l.Cycle(context.Background()); err != nil {
		t.Fatal(err)
	}
	if builder.calls != 0 {
		t.Fatalf("unexpected backlog sync while paused: %d", builder.calls)
	}
	if got := l.State(); got.Status != "paused" || len(got.ActiveCooks) != 0 {
		t.Fatalf("unexpected initial state: %+v", got)
	}
}
