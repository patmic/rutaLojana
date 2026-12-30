// Package httpx reúne lo que comparten todas las APIs: errores, JSON,
// middlewares y arranque del servidor.
package httpx

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"localidad/backend/shared/logging"
)

type Error struct {
	Status  int    `json:"-"`
	Code    string `json:"code"`
	Message string `json:"message"`
	TraceID string `json:"trace_id"`
}

func (e *Error) Error() string { return e.Code + ": " + e.Message }

func NewError(status int, code, message string) *Error {
	return &Error{Status: status, Code: code, Message: message}
}

func Invalid(message string) *Error {
	return NewError(http.StatusUnprocessableEntity, "invalid", message)
}

func NotFound(message string) *Error { return NewError(http.StatusNotFound, "not_found", message) }

func JSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	if v != nil {
		_ = json.NewEncoder(w).Encode(v)
	}
}

func WriteError(w http.ResponseWriter, r *http.Request, err error) {
	e := translate(err)
	if e.Status >= 500 {
		slog.ErrorContext(r.Context(), "error interno", "error", err.Error(), "path", r.URL.Path)
	}
	out := *e
	out.TraceID = logging.FromContext(r.Context()).TraceID
	JSON(w, e.Status, out)
}

// statusClientClosed es el código que usa Nginx cuando el cliente se fue.
const statusClientClosed = 499

// translate convierte errores de PostgreSQL en respuestas HTTP sin filtrar detalles.
func translate(err error) *Error {
	var e *Error
	if errors.As(err, &e) {
		return e
	}
	// La persona cerró la página antes de la respuesta: nadie la espera, y no es una falla.
	if errors.Is(err, context.Canceled) {
		return NewError(statusClientClosed, "cancelled", "La petición se canceló.")
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return NewError(http.StatusServiceUnavailable, "service_unavailable", "Tardamos demasiado en responder. Intenta de nuevo.")
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return NotFound("No existe el registro solicitado.")
	}
	var pg *pgconn.PgError
	if errors.As(err, &pg) {
		switch pg.Code {
		case "23505":
			return NewError(http.StatusConflict, "conflict", "Ya existe un registro con esos datos.")
		case "23P01":
			return NewError(http.StatusConflict, "conflict", "Ya está ocupado en ese horario. Elige otro.")
		case "23503":
			return NewError(http.StatusConflict, "conflict", "El registro está relacionado con otro que no existe o que todavía lo usa.")
		case "23514", "23502", "22003":
			return Invalid("Algún valor no cumple las reglas del campo.")
		case "22P02":
			return NewError(http.StatusBadRequest, "bad_request", "Algún identificador tiene un formato incorrecto.")
		// Lo escribe la base para la persona, cuando solo ella sabe por qué no se puede.
		case "RL001":
			return NewError(http.StatusConflict, "conflict", pg.Message)
		case "42501":
			return NewError(http.StatusForbidden, "forbidden", "No tienes permiso para esta operación.")
		}
	}
	return NewError(http.StatusInternalServerError, "internal", "Ocurrió un error inesperado.")
}

// Handler permite que los manejadores devuelvan el error en lugar de escribirlo.
type Handler func(w http.ResponseWriter, r *http.Request) error

func (h Handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if err := h(w, r); err != nil {
		WriteError(w, r, err)
	}
}

func Decode(r *http.Request, dst any) error {
	dec := json.NewDecoder(http.MaxBytesReader(nil, r.Body, 1<<20))
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		var e *Error
		if errors.As(err, &e) { // un campo que se valida al leerlo
			return e
		}
		return NewError(http.StatusBadRequest, "bad_request", "El cuerpo de la petición no es un JSON válido para esta operación.")
	}
	if err := dec.Decode(&struct{}{}); !errors.Is(err, io.EOF) {
		return NewError(http.StatusBadRequest, "bad_request", "El cuerpo debe contener un solo objeto JSON.")
	}
	return nil
}
