// Package sse envía eventos en vivo (Server-Sent Events) y los reparte entre
// las conexiones abiertas.
package sse

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"sync"
	"time"
)

type Message struct {
	Event string
	Data  any
}

// Stream escribe los mensajes de ch hasta que el cliente se va, el canal se
// cierra o se cumple el plazo (normalmente, el vencimiento del token).
func Stream(w http.ResponseWriter, r *http.Request, until time.Time, ch <-chan Message) {
	ctx, cancel := context.WithDeadline(r.Context(), until)
	defer cancel()
	rc := http.NewResponseController(w)
	_ = rc.SetReadDeadline(time.Time{})
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Accel-Buffering", "no")
	w.WriteHeader(http.StatusOK)
	_, _ = fmt.Fprint(w, ": conectado\n\n")
	_ = rc.Flush()

	ping := time.NewTicker(15 * time.Second)
	defer ping.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ping.C:
			if _, err := fmt.Fprint(w, ": ping\n\n"); err != nil {
				return
			}
		case m, ok := <-ch:
			if !ok {
				return
			}
			data, err := json.Marshal(m.Data)
			if err != nil {
				continue
			}
			if _, err := fmt.Fprintf(w, "event: %s\ndata: %s\n\n", m.Event, data); err != nil {
				return
			}
		}
		_ = rc.Flush()
	}
}

// Hub reparte mensajes por tema. Un cliente lento pierde mensajes en lugar de
// frenar a los demás.
type Hub struct {
	mu   sync.Mutex
	subs map[chan Message]string
	done bool
}

func NewHub(ctx context.Context) *Hub {
	h := &Hub{subs: map[chan Message]string{}}
	go func() {
		<-ctx.Done()
		h.mu.Lock()
		defer h.mu.Unlock()
		h.done = true
		for ch := range h.subs {
			close(ch)
		}
		clear(h.subs)
	}()
	return h
}

func (h *Hub) Subscribe(topic string) (<-chan Message, func()) {
	ch := make(chan Message, 64)
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.done {
		close(ch)
		return ch, func() {}
	}
	h.subs[ch] = topic
	return ch, func() {
		h.mu.Lock()
		defer h.mu.Unlock()
		delete(h.subs, ch)
	}
}

func (h *Hub) Publish(topic string, m Message) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for ch, t := range h.subs {
		if t == topic {
			select {
			case ch <- m:
			default:
			}
		}
	}
}

func (h *Hub) Active() bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	return len(h.subs) > 0
}
