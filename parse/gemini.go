package parse

import (
	"encoding/json"
	"strings"
)

// GeminiAdapter belongs to a single stream. Gemini emits assistant deltas
// without a final text event, so flush the text before tool calls and results.
type GeminiAdapter struct{ text strings.Builder }

func (g *GeminiAdapter) Parse(line []byte) ([]CanonicalEvent, error) {
	var msg struct {
		Type      string          `json:"type"`
		Timestamp json.RawMessage `json:"timestamp"`
		Injected  json.RawMessage `json:"_ts"`
		Role      string          `json:"role"`
		Content   string          `json:"content"`
		Tool      string          `json:"tool_name"`
		Status    json.RawMessage `json:"status"`
		Message   string          `json:"message"`
		Error     struct {
			Message string `json:"message"`
		} `json:"error"`
		Stats struct {
			In  int `json:"input_tokens"`
			Out int `json:"output_tokens"`
		} `json:"stats"`
	}
	if err := json.Unmarshal(line, &msg); err != nil {
		return nil, err
	}
	ts := parseTimestamp(parseTimestampField(msg.Injected), parseTimestampField(msg.Timestamp))
	var events []CanonicalEvent
	add := func(kind EventType, text string) {
		events = append(events, CanonicalEvent{Type: kind, Message: text, Timestamp: ts})
	}
	if msg.Type == "message" {
		if msg.Role == "assistant" && msg.Content != "" {
			g.text.WriteString(msg.Content)
			add(EventDelta, msg.Content)
		}
		return events, nil
	}
	if g.text.Len() > 0 {
		add(EventAction, "text:"+g.text.String())
		g.text.Reset()
	}
	switch msg.Type {
	case "init":
		add(EventInit, "session started")
	case "tool_use":
		add(EventAction, msg.Tool)
	case "tool_result":
		if string(msg.Status) == `"error"` {
			add(EventError, msg.Error.Message)
		}
	case "error":
		add(EventError, msg.Message)
	case "result":
		if string(msg.Status) == `"error"` {
			add(EventError, msg.Error.Message)
		} else {
			events = append(events, CanonicalEvent{Type: EventResult, Message: "turn complete", Timestamp: ts, TokensIn: msg.Stats.In, TokensOut: msg.Stats.Out})
		}
	}
	return events, nil
}
