package api

import (
	"testing"
	"time"
)

func TestFulfilled(t *testing.T) {
	now := time.Date(2026, 12, 29, 20, 0, 0, 0, time.UTC)
	past, future := now.Add(-time.Hour), now.Add(time.Hour)
	for _, c := range []struct {
		status string
		ends   time.Time
		want   bool
	}{
		{"completed", future, true}, {"completed", past, true},
		{"seated", past, true}, {"seated", future, false},
		{"confirmed", past, false}, {"pending", past, false}, {"cancelled", past, false}, {"no_show", past, false},
	} {
		if got := (reservation{Status: c.status, EndsAt: c.ends}).fulfilled(now); got != c.want {
			t.Errorf("%s, termina %s: %v", c.status, c.ends, got)
		}
	}
}
