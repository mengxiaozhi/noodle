package parse

import "testing"

func TestGeminiStream(t *testing.T) {
	registry := NewRegistry()
	inputs := []string{
		`{"type":"init","session_id":"a","model":"auto"}`,
		`{"type":"message","role":"user","content":"secret prompt"}`,
		`{"type":"message","role":"assistant","content":"hello ","delta":true}`,
		`{"type":"message","role":"assistant","content":"world","delta":true}`,
		`{"type":"tool_use","tool_name":"read_file","tool_id":"1"}`,
		`{"type":"tool_result","tool_id":"1","status":"success"}`,
		`{"type":"result","status":"success","stats":{"input_tokens":14,"output_tokens":2}}`,
	}
	var got []CanonicalEvent
	for _, line := range inputs {
		name, events, err := registry.ParseLine([]byte(line))
		if name != "gemini" || err != nil {
			t.Fatal(name, err)
		}
		got = append(got, events...)
	}
	if len(got) != 6 || got[3].Message != "text:hello world" || got[4].Message != "read_file" || got[5].Type != EventResult || got[5].TokensIn != 14 || got[5].TokensOut != 2 {
		t.Fatal(got)
	}
	_, events, err := registry.ParseLine([]byte(`{"type":"result","status":"error","error":{"message":"sign in"}}`))
	if err != nil || len(events) != 1 || events[0].Type != EventError || events[0].Message != "sign in" {
		t.Fatal(events, err)
	}
	name, _, err := registry.ParseLine([]byte(`{"type":"result","subtype":"success","result":"Claude output"}`))
	if err != nil || name != "claude" {
		t.Fatal(name, err)
	}
}
