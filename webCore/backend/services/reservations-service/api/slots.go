package api

import (
	"slices"
	"time"

	"localidad/backend/shared/auth"
	"localidad/backend/shared/hours"
	"localidad/backend/shared/httpx"
)

type Settings struct {
	CapacityPerSlot  int        `json:"capacity_per_slot" db:"capacity_per_slot"`
	MaxPartySize     int        `json:"max_party_size" db:"max_party_size"`
	SlotMinutes      int        `json:"slot_minutes" db:"slot_minutes"`
	StartEvery       int        `json:"start_every" db:"start_every"`
	Timezone         string     `json:"timezone" db:"timezone"`
	OpeningHours     hours.Week `json:"opening_hours" db:"opening_hours"`
	MinNoticeMinutes int        `json:"min_notice_minutes" db:"min_notice_minutes"`
	MaxDaysAhead     int        `json:"max_days_ahead" db:"max_days_ahead"`
}

// Mientras el negocio no configure su horario, no ofrece turnos.
var defaultSettings = Settings{
	CapacityPerSlot: 20, MaxPartySize: 10, SlotMinutes: 60,
	Timezone: "America/Guayaquil", OpeningHours: hours.Week{},
	MinNoticeMinutes: 60, MaxDaysAhead: 60,
}

func (s Settings) location() (*time.Location, error) {
	loc, err := time.LoadLocation(s.Timezone)
	if err != nil {
		return nil, httpx.Invalid("La zona horaria no es válida.")
	}
	return loc, nil
}

func (s Settings) step() time.Duration { return time.Duration(s.SlotMinutes) * time.Minute }

// every es cada cuánto empieza un turno. Sin ajuste, cuando termina el anterior.
func (s Settings) every() time.Duration {
	if s.StartEvery > 0 {
		return time.Duration(s.StartEvery) * time.Minute
	}
	return s.step()
}

// ownStart es lo que se guarda: null sigue a la duración del turno.
func (s Settings) ownStart() (*int, error) {
	if s.StartEvery == 0 || s.StartEvery == s.SlotMinutes {
		return nil, nil
	}
	if !slices.Contains([]int{15, 20, 30, 45, 60, 90, 120}, s.StartEvery) {
		return nil, httpx.Invalid("Un turno puede empezar cada 15, 20, 30, 45, 60, 90 o 120 minutos.")
	}
	return &s.StartEvery, nil
}

// window dice desde y hasta cuándo se puede reservar. La anticipación mínima es
// para los clientes: el negocio puede anotar a quien llama para dentro de un rato.
func (s Settings) window(role auth.Role) (from, until time.Time) {
	now := time.Now()
	from, until = now, now.AddDate(0, 0, s.MaxDaysAhead+1)
	if role == auth.Customer || role == auth.Visitor {
		from = now.Add(time.Duration(s.MinNoticeMinutes) * time.Minute)
	}
	return from, until
}

// slots devuelve los turnos de un día local. El último de cada tramo empieza a
// tiempo para terminar antes del cierre. Si el negocio cierra de madrugada, se
// reserva hasta la medianoche.
func (s Settings) slots(year int, month time.Month, day int) ([]time.Time, error) {
	loc, err := s.location()
	if err != nil {
		return nil, err
	}
	at := func(clock string) time.Time {
		t, _ := time.Parse("15:04", clock)
		return time.Date(year, month, day, t.Hour(), t.Minute(), 0, 0, loc)
	}
	var out []time.Time
	for _, span := range s.OpeningHours.Day(time.Date(year, month, day, 12, 0, 0, 0, loc)) {
		end := at(span[1])
		if span.Overnight() {
			end = time.Date(year, month, day+1, 0, 0, 0, 0, loc)
		}
		for t := at(span[0]); !t.Add(s.step()).After(end); t = t.Add(s.every()) {
			out = append(out, t)
		}
	}
	return out, nil
}

func (s Settings) isSlot(t time.Time) (bool, error) {
	loc, err := s.location()
	if err != nil {
		return false, err
	}
	y, m, d := t.In(loc).Date()
	all, err := s.slots(y, m, d)
	if err != nil {
		return false, err
	}
	for _, slot := range all {
		if slot.Equal(t) {
			return true, nil
		}
	}
	return false, nil
}
