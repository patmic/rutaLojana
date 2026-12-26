// Package logging configura slog en JSON y agrega a cada línea el X-Trace-ID y
// el X-Tenant-ID de la petición en curso.
package logging

import (
	"context"
	"log/slog"
	"os"
)

type metaKey struct{}

// Meta viaja como puntero en el contexto para que un middleware interno pueda
// completar el negocio después de que el externo creó la traza.
type Meta struct {
	TraceID  string
	TenantID string
}

func WithMeta(ctx context.Context, m *Meta) context.Context {
	return context.WithValue(ctx, metaKey{}, m)
}

func FromContext(ctx context.Context) *Meta {
	if m, ok := ctx.Value(metaKey{}).(*Meta); ok {
		return m
	}
	return &Meta{}
}

type handler struct{ slog.Handler }

func (h handler) Handle(ctx context.Context, r slog.Record) error {
	m := FromContext(ctx)
	if m.TraceID != "" {
		r.AddAttrs(slog.String("trace_id", m.TraceID))
	}
	if m.TenantID != "" {
		r.AddAttrs(slog.String("tenant_id", m.TenantID))
	}
	return h.Handler.Handle(ctx, r)
}

func (h handler) WithAttrs(a []slog.Attr) slog.Handler { return handler{h.Handler.WithAttrs(a)} }
func (h handler) WithGroup(n string) slog.Handler      { return handler{h.Handler.WithGroup(n)} }

func Setup(service, level string) {
	var l slog.Level
	if err := l.UnmarshalText([]byte(level)); err != nil {
		l = slog.LevelInfo
	}
	base := slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: l})
	slog.SetDefault(slog.New(handler{base}).With("service", service))
}
