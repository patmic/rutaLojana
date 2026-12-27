package api

import (
	"encoding/json"
	"testing"
	"time"

	"localidad/backend/shared/auth"
	"localidad/backend/shared/hours"
)

func TestSlots(t *testing.T) {
	s := defaultSettings
	s.SlotMinutes = 90
	s.OpeningHours = week(t, `{"6": ["12:00", "17:00"], "7": ["12:00", "13:00"]}`)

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
	if err := json.Unmarshal([]byte(`{"opening_hours": {"8": ["12:00", "13:00"]}}`), &s); err == nil {
		t.Error("el día 8 debe rechazarse")
	}
}

func TestSplitDay(t *testing.T) {
	s := defaultSettings
	s.OpeningHours = week(t, `{"6": [["08:00", "10:00"], ["15:30", "17:30"]]}`)
	got, err := s.slots(2026, 12, 26)
	if err != nil || len(got) != 4 {
		t.Fatalf("esperaba dos turnos en la mañana y dos en la tarde; obtuve %v, %v", got, err)
	}
	if h, m, _ := got[2].Clock(); h != 15 || m != 30 {
		t.Errorf("la tarde empieza a las 15:30, obtuve %d:%02d", h, m)
	}
}

func TestWindow(t *testing.T) {
	s := defaultSettings
	s.MinNoticeMinutes, s.MaxDaysAhead = 120, 7
	soon := time.Now().Add(30 * time.Minute)
	if from, _ := s.window(auth.Customer); !soon.Before(from) {
		t.Error("el cliente debe reservar con dos horas de anticipación")
	}
	if from, until := s.window(auth.TenantStaff); soon.Before(from) || time.Now().AddDate(0, 0, 9).Before(until) {
		t.Error("el negocio anota reservas sin anticipación, pero con la misma fecha límite")
	}
}

func week(t *testing.T, raw string) (w hours.Week) {
	t.Helper()
	if err := json.Unmarshal([]byte(raw), &w); err != nil {
		t.Fatal(err)
	}
	return w
}
