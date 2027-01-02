package api

import (
	"net/http"

	"localidad/backend/shared/auth"
	"localidad/backend/shared/httpx"
)

// Perfiles que se eligen al entrar al panel.
const (
	profileDispatch = "despacho"
	profileManager  = "gerencia"
)

// applyProfile ajusta la sesión al perfil elegido. La gerencia puede entrar a
// despachar, y entonces su token solo sirve para eso. El equipo no puede entrar
// como gerencia. Sin perfil vale el de la cuenta. Al superAdmin no se le mira el
// perfil: entra siempre con acceso a todo.
func applyProfile(u *account, profile string) error {
	if auth.Role(u.Role) == auth.Superadmin {
		return nil
	}
	switch profile {
	case "", profileDispatch, profileManager:
	default:
		return httpx.Invalid("El perfil debe ser despacho o gerencia.")
	}
	switch auth.Role(u.Role) {
	case auth.TenantStaff:
		if profile == profileManager {
			return httpx.NewError(http.StatusForbidden, "wrong_profile", "Esta cuenta no es de Gerencia. Elige Despachos para entrar.")
		}
	case auth.TenantAdmin:
		if profile == profileDispatch {
			job := auth.Dispatch
			u.Role, u.Job = string(auth.TenantStaff), &job
		}
	}
	return nil
}

// currentProfile es el perfil con el que se abrió la sesión, para conservarlo al
// renovarla.
func currentProfile(c *auth.Claims) string {
	if c.Role == auth.TenantStaff {
		return profileDispatch
	}
	return ""
}
