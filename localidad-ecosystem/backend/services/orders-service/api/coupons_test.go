package api

import (
	"testing"
	"time"
)

func TestWorth(t *testing.T) {
	ten, five := 10.0, 5.0
	for _, c := range []struct {
		name     string
		p        promo
		subtotal int64
		want     int64
		known    bool
	}{
		{"porcentaje", promo{Kind: "percentage", DiscountValue: &ten}, 1235, 124, true},
		{"valor fijo", promo{Kind: "fixed_amount", DiscountValue: &five}, 1235, 500, true},
		{"nunca más que la cuenta", promo{Kind: "fixed_amount", DiscountValue: &five}, 350, 350, true},
		{"2 × 1 depende de los platos", promo{Kind: "two_for_one"}, 1235, 0, false},
	} {
		if got, known := c.p.worth(c.subtotal); got != c.want || known != c.known {
			t.Errorf("%s: %d %v, se esperaba %d %v", c.name, got, known, c.want, c.known)
		}
	}
}

func TestToday(t *testing.T) {
	code, later := "NUEVO", time.Now().Add(time.Hour)
	got := today([]Coupon{
		{PromotionID: "a", State: "expired", Code: "VIEJO"},
		{PromotionID: "b", State: "free"},
		{PromotionID: "a", State: "used", Code: "VIEJO"},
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
