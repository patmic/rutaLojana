// Package telemetry envía eventos a observability-service sin bloquear las
// peticiones: si el servicio no responde, los eventos se descartan.
package telemetry

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"time"
)

type Event struct {
	TenantID   string          `json:"tenant_id,omitempty"`
	TraceID    string          `json:"trace_id,omitempty"`
	Source     string          `json:"source"`
	Module     string          `json:"module"`
	Kind       string          `json:"kind"`
	Level      string          `json:"level"`
	Message    string          `json:"message"`
	DurationMs *float64        `json:"duration_ms,omitempty"`
	HTTPStatus *int            `json:"http_status,omitempty"`
	Payload    json.RawMessage `json:"payload,omitempty"`
	OccurredAt time.Time       `json:"occurred_at"`
}

const maxBatch = 100

type Reporter struct {
	url    string
	queue  chan Event
	client *http.Client
}

func NewReporter(ctx context.Context, baseURL string) *Reporter {
	r := &Reporter{url: baseURL + "/internal/events", queue: make(chan Event, 2000), client: &http.Client{Timeout: 3 * time.Second}}
	go r.run(ctx)
	return r
}

func (r *Reporter) Report(e Event) {
	select {
	case r.queue <- e:
	default:
	}
}

func (r *Reporter) run(ctx context.Context) {
	tick := time.NewTicker(time.Second)
	defer tick.Stop()
	var batch []Event
	flush := func() {
		if len(batch) == 0 {
			return
		}
		body, _ := json.Marshal(batch)
		batch = nil
		if res, err := r.client.Post(r.url, "application/json", bytes.NewReader(body)); err == nil {
			res.Body.Close()
		}
	}
	for {
		select {
		case e := <-r.queue:
			if batch = append(batch, e); len(batch) >= maxBatch {
				flush()
			}
		case <-tick.C:
			flush()
		case <-ctx.Done():
			flush()
			return
		}
	}
}
