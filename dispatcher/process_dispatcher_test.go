package dispatcher

import (
	"slices"
	"testing"
)

func TestProcessCodexExplicitSandbox(t *testing.T) {
	for _, flags := range [][]string{{"--sandbox", "workspace-write"}, {"--sandbox=read-only"}, {"-s", "read-only"}} {
		d := NewProcessDispatcher(ProcessDispatcherConfig{ProviderConfigs: ProviderConfigs{Codex: ProviderConfig{Args: flags}}})
		cmd, err := d.buildCmd(DispatchRequest{Provider: "codex", Model: "test"}, "")
		if err != nil {
			t.Fatal(err)
		}
		if slices.Contains(cmd.Args, "--dangerously-bypass-approvals-and-sandbox") || !slices.Equal(cmd.Args[len(cmd.Args)-len(flags):], flags) {
			t.Fatalf("unexpected sandbox flags: %v", cmd.Args)
		}
	}
}
