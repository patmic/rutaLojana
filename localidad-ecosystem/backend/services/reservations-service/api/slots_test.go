package api

import (
	"encoding/json"
	"testing"
	"time"
)

func TestSlots(t *testing.T) {
	s := defaultSettings
	s.SlotMinutes = 90
	s.OpeningHours = json.RawMessage(`{"6": ["12:00", "17:00"], "7": ["12:00", "13:00"]}`)

	got, err := s.slots(2026, 12, 26) // sábado
	if err != nil || len(got) != 3 {
		t.Fatalf("esperaba 12:00, 13:30 y 15:00; obtuve %v, %v", got, err)
	}
	if want := time.Date(2026, 12, 26, 17, 0, 0, 0, time.UTC); !got[0].Equal(want) {
		t.Errorf("12:00 en Ecuador es %v UTC, obtuve %v", want, got[0].UTC())
	}
	if got, _ := s.slots(2026, 12, 27); len(got) != 0 {
		t.Errorf("un turno de 90 minutos no cabe en una hora: %v", got)
	}
	if got, _ := s.slots(2026, 12, 28); len(got) != 0 {
		t.Errorf("el lunes está cerrado: %v", got)
	}
	if ok, _ := s.isSlot(got[1]); !ok {
		t.Error("13:30 debe ser un turno")
	}
	if ok, _ := s.isSlot(got[1].Add(time.Minute)); ok {
		t.Error("13:31 no debe ser un turno")
	}
	s.OpeningHours = json.RawMessage(`{"8": ["12:00", "13:00"]}`)
	if _, _, err := s.parse(); err == nil {
		t.Error("el día 8 debe rechazarse")
	}
}

func TestMinNotice(t *testing.T) {
	now := time.Date(2026, 12, 26, 10, 0, 0, 0, time.UTC)
	s := Settings{MinNoticeMinutes: 90}
	if got := s.earliest(now, true); !got.Equal(now.Add(90 * time.Minute)) {
		t.Errorf("el cliente reserva con 90 minutos: %v", got)
	}
	if got := s.earliest(now, false); !got.Equal(now) {
		t.Errorf("el negocio anota sin anticipación: %v", got)
	}
	for minutes, want := range map[int]string{30: "30 minutos", 60: "1 hora", 90: "90 minutos", 1440: "24 horas"} {
		if got := (Settings{MinNoticeMinutes: minutes}).noticeText(); got != want {
			t.Errorf("%d: esperaba %q, obtuve %q", minutes, want, got)
		}
	}
}
