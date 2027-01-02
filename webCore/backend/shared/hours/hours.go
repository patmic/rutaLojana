// Package hours lee el horario de un negocio, con uno o varios tramos por día.
package hours

import (
	"encoding/json"
	"slices"
	"strings"
	"time"

	"localidad/backend/shared/httpx"
)

// Span es un tramo abierto, por ejemplo {"08:00", "13:00"}. Un bar puede cerrar de
// madrugada: {"18:00", "02:00"} termina al día siguiente.
type Span [2]string

// Week va del día 1 (lunes) al 7 (domingo). Un día ausente está cerrado.
type Week map[string][]Span

const (
	maxSpans = 4
	// Un cierre más tarde que esto es, casi seguro, una hora mal escrita.
	latestClose = "06:00"
)

// Overnight dice si el tramo pasa de medianoche.
func (s Span) Overnight() bool { return s[1] < s[0] }

// Parse acepta el formato con tramos, {"1": [["08:00", "13:00"], ["15:00", "20:00"]]},
// y el anterior de un solo tramo, {"1": ["08:00", "20:00"]}.
func Parse(raw json.RawMessage) (Week, error) {
	invalid := httpx.Invalid("El horario no es válido.")
	var days map[string]json.RawMessage
	if json.Unmarshal(raw, &days) != nil {
		return nil, invalid
	}
	week := Week{}
	for day, value := range days {
		if len(day) != 1 || day < "1" || day > "7" {
			return nil, httpx.Invalid("Los días del horario van de 1 (lunes) a 7 (domingo).")
		}
		var spans []Span
		var one Span
		if json.Unmarshal(value, &spans) != nil {
			if json.Unmarshal(value, &one) != nil {
				return nil, invalid
			}
			spans = []Span{one}
		}
		if len(spans) == 0 {
			continue
		}
		if len(spans) > maxSpans {
			return nil, httpx.Invalid("Cada día admite hasta cuatro tramos.")
		}
		slices.SortFunc(spans, func(a, b Span) int { return strings.Compare(a[0], b[0]) })
		for i, s := range spans {
			_, err1 := time.Parse("15:04", s[0])
			_, err2 := time.Parse("15:04", s[1])
			late := s.Overnight() && s[1] <= latestClose && i == len(spans)-1
			if err1 != nil || err2 != nil || len(s[0]) != 5 || len(s[1]) != 5 || (s[1] <= s[0] && !late) {
				return nil, httpx.Invalid("Cada tramo necesita una hora de apertura anterior a la de cierre. De madrugada se puede cerrar hasta las 06:00.")
			}
			if i > 0 && s[0] < spans[i-1][1] {
				return nil, httpx.Invalid("Los tramos de un día no pueden cruzarse.")
			}
		}
		week[day] = spans
	}
	return week, nil
}

// UnmarshalJSON valida al leer, venga de una petición o de la base.
func (w *Week) UnmarshalJSON(raw []byte) (err error) {
	*w, err = Parse(raw)
	return err
}

// Day devuelve los tramos de una fecha.
func (w Week) Day(date time.Time) []Span {
	return w[string(rune('0'+(int(date.Weekday())+6)%7+1))]
}
