package hours

import (
	"encoding/json"
	"testing"
	"time"
)

func TestParse(t *testing.T) {
	week, err := Parse(json.RawMessage(`{"1": ["08:00", "20:00"], "6": [["15:30", "20:00"], ["08:00", "12:00"]], "7": []}`))
	if err != nil {
		t.Fatal(err)
	}
	saturday := time.Date(2026, 12, 26, 12, 0, 0, 0, time.UTC)
	if got := week.Day(saturday); len(got) != 2 || got[0] != (Span{"08:00", "12:00"}) {
		t.Errorf("el sábado tiene dos tramos ordenados, obtuve %v", got)
	}
	if got := week.Day(saturday.AddDate(0, 0, 2)); len(got) != 1 || got[0] != (Span{"08:00", "20:00"}) {
		t.Errorf("el formato de un solo tramo sigue valiendo, obtuve %v", got)
	}
	if got := week.Day(saturday.AddDate(0, 0, 1)); len(got) != 0 {
		t.Errorf("un día sin tramos está cerrado, obtuve %v", got)
	}
}

func TestParseOvernight(t *testing.T) {
	week, err := Parse(json.RawMessage(`{"5": [["18:00", "02:00"], ["12:00", "15:00"]]}`))
	if err != nil {
		t.Fatal(err)
	}
	friday := week.Day(time.Date(2026, 12, 25, 12, 0, 0, 0, time.UTC))
	if len(friday) != 2 || friday[0].Overnight() || !friday[1].Overnight() {
		t.Errorf("el tramo de la noche termina al día siguiente, obtuve %v", friday)
	}
}

func TestParseRejects(t *testing.T) {
	for name, raw := range map[string]string{
		"día inexistente":  `{"8": ["08:00", "12:00"]}`,
		"cierre temprano":  `{"1": ["12:00", "08:00"]}`,
		"sin duración":     `{"1": ["12:00", "12:00"]}`,
		"noche primero":    `{"1": [["01:00", "00:30"], ["12:00", "15:00"]]}`,
		"hora corta":       `{"1": ["8:00", "12:00"]}`,
		"hora imposible":   `{"1": ["25:00", "26:00"]}`,
		"tramos cruzados":  `{"1": [["08:00", "13:00"], ["12:00", "20:00"]]}`,
		"demasiados":       `{"1": [["01:00","02:00"],["03:00","04:00"],["05:00","06:00"],["07:00","08:00"],["09:00","10:00"]]}`,
		"no es un horario": `{"1": "todo el día"}`,
		"no es un objeto":  `[]`,
	} {
		if _, err := Parse(json.RawMessage(raw)); err == nil {
			t.Errorf("%s: debía rechazarse", name)
		}
	}
}
