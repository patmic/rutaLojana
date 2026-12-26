package api

import (
	"encoding/json"
	"strconv"
	"time"

	"localidad/backend/shared/httpx"
)

type Settings struct {
	CapacityPerSlot int `json:"capacity_per_slot" db:"capacity_per_slot"`
	MaxPartySize    int `json:"max_party_size" db:"max_party_size"`
	SlotMinutes     int `json:"slot_minutes" db:"slot_minutes"`
	// Antelación con la que debe reservar un cliente. El negocio puede anotar sin ella.
	MinNoticeMinutes int             `json:"min_notice_minutes" db:"min_notice_minutes"`
	Timezone         string          `json:"timezone" db:"timezone"`
	OpeningHours     json.RawMessage `json:"opening_hours" db:"opening_hours"`
}

// Mientras el negocio no configure su horario, no ofrece turnos.
var defaultSettings = Settings{
	CapacityPerSlot: 20, MaxPartySize: 10, SlotMinutes: 60, MinNoticeMinutes: 60,
	Timezone: "America/Guayaquil", OpeningHours: json.RawMessage(`{}`),
}

// earliest es el primer momento que se puede reservar.
func (s Settings) earliest(now time.Time, customer bool) time.Time {
	if !customer {
		return now
	}
	return now.Add(time.Duration(s.MinNoticeMinutes) * time.Minute)
}

func (s Settings) noticeText() string {
	n, one, many := s.MinNoticeMinutes, "minuto", "minutos"
	if n%60 == 0 {
		n, one, many = n/60, "hora", "horas"
	}
	if n == 1 {
		return "1 " + one
	}
	return strconv.Itoa(n) + " " + many
}

type hours map[string][2]string

func (s Settings) parse() (hours, *time.Location, error) {
	loc, err := time.LoadLocation(s.Timezone)
	if err != nil {
		return nil, nil, httpx.Invalid("La zona horaria no es válida.")
	}
	var h hours
	if err := json.Unmarshal(s.OpeningHours, &h); err != nil {
		return nil, nil, httpx.Invalid("El horario no es válido.")
	}
	for day, span := range h {
		if len(day) != 1 || day < "1" || day > "7" {
			return nil, nil, httpx.Invalid("Los días del horario van de 1 (lunes) a 7 (domingo).")
		}
		from, err1 := time.Parse("15:04", span[0])
		to, err2 := time.Parse("15:04", span[1])
		if err1 != nil || err2 != nil || !to.After(from) {
			return nil, nil, httpx.Invalid("Cada día necesita una hora de apertura anterior a la de cierre.")
		}
	}
	return h, loc, nil
}

// slots devuelve los turnos de un día local. El último empieza a tiempo para
// terminar antes del cierre.
func (s Settings) slots(year int, month time.Month, day int) ([]time.Time, error) {
	h, loc, err := s.parse()
	if err != nil {
		return nil, err
	}
	weekday := time.Date(year, month, day, 12, 0, 0, 0, loc).Weekday()
	key := string(rune('0' + (int(weekday)+6)%7 + 1))
	span, open := h[key]
	if !open {
		return nil, nil
	}
	at := func(clock string) time.Time {
		t, _ := time.Parse("15:04", clock)
		return time.Date(year, month, day, t.Hour(), t.Minute(), 0, 0, loc)
	}
	step := time.Duration(s.SlotMinutes) * time.Minute
	var out []time.Time
	for t := at(span[0]); !t.Add(step).After(at(span[1])); t = t.Add(step) {
		out = append(out, t)
	}
	return out, nil
}

func (s Settings) isSlot(t time.Time) (bool, error) {
	loc, err := time.LoadLocation(s.Timezone)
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
