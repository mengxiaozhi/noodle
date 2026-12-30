package config

import "testing"

func TestGeminiConfig(t *testing.T) {
	cfg, err := Parse([]byte("[routing.defaults]\nprovider='gemini'\n[agents.gemini]\nargs=['--sandbox']\n"))
	if err != nil || !Validate(cfg).CanSpawn() || cfg.Routing.Defaults.Provider != "gemini" || cfg.Routing.Defaults.Model != "auto" || len(cfg.Agents.Gemini.Args) != 1 {
		t.Fatal(cfg, err)
	}
}
