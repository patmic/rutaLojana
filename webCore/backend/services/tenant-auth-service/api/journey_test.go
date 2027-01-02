package api

import (
	"strings"
	"testing"
)

func TestValidateJourney(t *testing.T) {
	good := func() journey {
		return journey{RouteID: "norte", StopID: "tamal-lojano", Travel: "foot", Device: "a"}
	}
	j := good()
	if err := validateJourney(&j); err != nil || j.Stops == nil {
		t.Fatalf("una ruta correcta se guarda, con su lista vacía: %v %v", err, j.Stops)
	}
	for name, spoil := range map[string]func(*journey){
		"ruta":       func(j *journey) { j.RouteID = "Norte 1" },
		"parada":     func(j *journey) { j.StopID = "" },
		"modo":       func(j *journey) { j.Travel = "avión" },
		"sin equipo": func(j *journey) { j.Device = "" },
		"equipo":     func(j *journey) { j.Device = strings.Repeat("x", 65) },
		"propia":     func(j *journey) { j.Stops = []string{"bien", "<mal>"} },
		"demasiadas": func(j *journey) { j.Stops = strings.Split(strings.Repeat("a ", 61), " ")[:61] },
	} {
		j := good()
		spoil(&j)
		if validateJourney(&j) == nil {
			t.Errorf("%s: debía rechazarse", name)
		}
	}
}
