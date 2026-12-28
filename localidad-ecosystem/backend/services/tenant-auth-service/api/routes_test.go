package api

import "testing"

func TestValidateRoutes(t *testing.T) {
	stop := func(id string, path ...[2]float64) routeStop { return routeStop{TenantID: id, Path: path} }
	ok := []route{{ID: "norte", Name: " Norte ", Stops: []routeStop{stop("a-uno"), stop("b-dos", [2]float64{-79.2, -3.99})}}}
	if err := validateRoutes(ok); err != nil {
		t.Fatalf("una ruta correcta no debe fallar: %v", err)
	}
	if ok[0].Name != "Norte" || ok[0].Stops[0].Path == nil {
		t.Error("el nombre se recorta y un camino vacío queda como lista")
	}
	dos := []route{{ID: "norte", Name: "Norte", Stops: []routeStop{stop("a-uno")}}, {ID: "cafe", Name: "Café", Stops: []routeStop{stop("a-uno")}}}
	if err := validateRoutes(dos); err != nil {
		t.Errorf("un negocio puede estar en dos rutas: %v", err)
	}
	for name, bad := range map[string][]route{
		"negocio repetido": {{ID: "norte", Name: "Norte", Stops: []routeStop{stop("a-uno"), stop("a-uno")}}},
		"sin nombre":       {{ID: "norte", Name: " "}},
		"identificador":    {{ID: "Norte 1", Name: "Norte"}},
		"fuera del mapa":   {{ID: "norte", Name: "Norte", Stops: []routeStop{stop("a-uno", [2]float64{-3.99, -179.2})}}},
	} {
		if validateRoutes(bad) == nil {
			t.Errorf("%s: debía rechazarse", name)
		}
	}
}
