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

func TestStartEvery(t *testing.T) {
	s := defaultSettings
	s.SlotMinutes, s.StartEvery = 90, 30
	s.OpeningHours = week(t, `{"6": ["12:00", "15:00"]}`)
	got, err := s.slots(2026, 12, 26)
	if err != nil || len(got) != 4 {
		t.Fatalf("esperaba 12:00, 12:30, 13:00 y 13:30; obtuve %v, %v", got, err)
	}
	if got[1].Sub(got[0]) != 30*time.Minute {
		t.Errorf("los turnos empiezan cada media hora: %v", got)
	}
	// Quien empezó a las 12:00 sigue ahí a las 13:00 y ya no a las 13:30.
	used := []usage{{got[0], got[0].Add(s.step()), 4}}
	if seatsAt(used, got[2], got[2].Add(s.step())) != 4 || seatsAt(used, got[3], got[3].Add(s.step())) != 0 {
		t.Error("el cupo cuenta a quienes se cruzan con el turno")
	}
}

func TestOwnStart(t *testing.T) {
	s := defaultSettings
	for _, same := range []int{0, s.SlotMinutes} {
		s.StartEvery = same
		if got, err := s.ownStart(); got != nil || err != nil {
			t.Errorf("%d sigue a la duración del turno: %v, %v", same, got, err)
		}
	}
	s.StartEvery = 30
	if got, err := s.ownStart(); err != nil || got == nil || *got != 30 {
		t.Errorf("30 se guarda: %v, %v", got, err)
	}
	s.StartEvery = 17
	if _, err := s.ownStart(); err == nil {
		t.Error("17 no es una opción")
	}
}

func TestValidPhone(t *testing.T) {
	for phone, want := range map[string]bool{
		"+593991234567": true, "+59372570000": true, "+12025550123": true,
		"+59399123456": false, "+5939912345678": false, "+593891234567": false, "+5931257000": false, "+1234": false,
	} {
		if validPhone(phone) != want {
			t.Errorf("validPhone(%s) debía ser %v", phone, want)
		}
	}
}

func TestStay(t *testing.T) {
	now := time.Date(2026, 12, 26, 19, 0, 0, 0, time.UTC)
	at := func(min int) time.Time { return now.Add(time.Duration(min) * time.Minute) }
	next := func(min int) *time.Time { t := at(min); return &t }
	for name, c := range map[string]struct {
		booked, ends int
		next         *time.Time
		ok           bool
	}{
		"a su hora":                           {0, 60, nil, true},
		"antes de su hora":                    {30, 60, nil, true},
		"tan temprano que no habría empezado": {90, 150, nil, true},
		"recortado a la siguiente":            {0, 40, next(40), true},
		"la siguiente es muy pronto":          {0, 10, next(10), false},
		"la siguiente es antes de la suya":    {60, 30, next(30), false},
	} {
		got, ok := stay(now, at(c.booked), time.Hour, c.next)
		if ok != c.ok || !got.Equal(at(c.ends)) {
			t.Errorf("%s: obtuve %v, %v", name, got, ok)
		}
	}
}

func week(t *testing.T, raw string) (w hours.Week) {
	t.Helper()
	if err := json.Unmarshal([]byte(raw), &w); err != nil {
		t.Fatal(err)
	}
	return w
}
