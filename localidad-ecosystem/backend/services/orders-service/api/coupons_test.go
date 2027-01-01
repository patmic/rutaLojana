package api

import (
	"testing"
	"time"
)

func TestWorth(t *testing.T) {
	n := func(v float64) *float64 { return &v }
	tamal, cafe := []string{"tamal"}, []string{"cafe"}
	bill := []line{{"tamal", 2.5, 2}, {"tamal", 3, 1}, {"cafe", 1.25, 1}} // 9,25
	for _, c := range []struct {
		name  string
		d     deal
		want  int64
		known bool
	}{
		{"porcentaje de la cuenta", deal{Kind: "percentage", DiscountValue: n(10)}, 93, true},
		{"dólares de la cuenta", deal{Kind: "fixed_amount", DiscountValue: n(5)}, 500, true},
		{"nunca más que la cuenta", deal{Kind: "fixed_amount", DiscountValue: n(50)}, 925, true},
		{"2 × 1 sin plato", deal{Kind: "two_for_one"}, 0, false},
		{"un solo tamal, el más caro", deal{Kind: "percentage", DiscountValue: n(20), ProductIDs: tamal, OneUnit: true}, 60, true},
		{"todos los tamales", deal{Kind: "percentage", DiscountValue: n(20), ProductIDs: tamal}, 160, true},
		{"un café gratis", deal{Kind: "percentage", DiscountValue: n(100), ProductIDs: cafe, OneUnit: true}, 125, true},
		{"dólares en cada uno, sin pasar de su precio", deal{Kind: "fixed_amount", DiscountValue: n(2.75), ProductIDs: tamal}, 775, true},
		{"2 × 1: sale gratis el más barato del par", deal{Kind: "two_for_one", ProductIDs: tamal, OneUnit: true}, 250, true},
		{"2 × 1 con uno solo no alcanza", deal{Kind: "two_for_one", ProductIDs: cafe, OneUnit: true}, 0, true},
		{"el plato no está", deal{Kind: "percentage", DiscountValue: n(20), ProductIDs: []string{"cuy"}}, 0, true},
	} {
		if got, known := c.d.worth(bill, 925); got != c.want || known != c.known {
			t.Errorf("%s: %d %v, se esperaba %d %v", c.name, got, known, c.want, c.known)
		}
	}
}

func TestDealTitle(t *testing.T) {
	n := func(v float64) *float64 { return &v }
	for want, d := range map[string]deal{
		"20 % menos en 1 Tamal":     {Kind: "percentage", DiscountValue: n(20), ProductName: "Tamal"},
		"12,5 % menos en tu cuenta": {Kind: "percentage", DiscountValue: n(12.5)},
		"$1 menos en 1 Café":        {Kind: "fixed_amount", DiscountValue: n(1), ProductName: "Café"},
		"$0,50 menos en tu cuenta":  {Kind: "fixed_amount", DiscountValue: n(0.5)},
		"Gratis: 1 Café":            {Kind: "percentage", DiscountValue: n(100), ProductName: "Café"},
		"2 × 1 en Café":             {Kind: "two_for_one", ProductName: "Café"},
	} {
		if got := d.title(); got != want {
			t.Errorf("%q, se esperaba %q", got, want)
		}
	}
}

// 100 tamales, 50 cecinas y 50 cafés en 100 papeles: dos ofertas en cada uno.
func TestDealCards(t *testing.T) {
	for _, c := range []struct {
		quantities []int
		cards      int
		low, high  int
	}{{[]int{50, 100, 50}, 100, 2, 2}, {[]int{100, 20}, 120, 1, 1}, {[]int{3, 3}, 3, 2, 2}, {[]int{5, 3, 1}, 5, 1, 2}} {
		got, count := dealCards(c.quantities, c.cards), make([]int, len(c.quantities))
		for _, card := range got {
			if len(card) < c.low || len(card) > c.high {
				t.Errorf("%v: un papel lleva %d ofertas", c.quantities, len(card))
			}
			seen := map[int]bool{}
			for _, o := range card {
				if seen[o] {
					t.Errorf("%v: una oferta se repite en un papel", c.quantities)
				}
				seen[o] = true
				count[o]++
			}
		}
		for i := range count {
			if count[i] != c.quantities[i] {
				t.Errorf("%v: salieron %d de la oferta %d", c.quantities, count[i], i)
			}
		}
	}
}

func TestCleanCode(t *testing.T) {
	if got, err := cleanCode(" k7m2p-9qxrt "); err != nil || got != "K7M2P9QXRT" {
		t.Error(got, err)
	}
	for _, bad := range []string{"", "K7M2P", "K7M2P9QXR0", "K7M2P9QXRTT"} {
		if _, err := cleanCode(bad); err == nil {
			t.Errorf("%q pasó", bad)
		}
	}
	a, _ := newCode()
	if got, err := cleanCode(a); err != nil || got != a {
		t.Error("el código generado no se puede leer", a, err)
	}
}

func TestToday(t *testing.T) {
	a, b := "a", "b"
	code, later := "NUEVO", time.Now().Add(time.Hour)
	got := today([]Coupon{
		{PromotionID: &a, State: "expired", Code: "VIEJO"},
		{PromotionID: &b, State: "free"},
		{PromotionID: &a, State: "used", Code: "VIEJO"},
	}, []promo{{ID: "a", CouponCode: &code, EndsAt: later}})
	if got[0].State != "free" || got[0].Code != "NUEVO" || !got[0].ExpiresAt.Equal(later) {
		t.Error("una promoción alargada vuelve a valer", got[0])
	}
	if got[1].State != "expired" {
		t.Error("una promoción en pausa no descuenta", got[1])
	}
	if got[2].State != "used" || got[2].Code != "VIEJO" {
		t.Error("lo usado no cambia", got[2])
	}
}

func TestFirstName(t *testing.T) {
	for in, want := range map[string]string{"Ana Ruiz (Cocina)": "Ana Ruiz", "ana@x.test (Cocina)": "Otra persona", "": "Otra persona"} {
		if got := firstName(in); got != want {
			t.Errorf("%q: %q, se esperaba %q", in, got, want)
		}
	}
}
