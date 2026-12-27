import type { Tenant } from "@localidad/api-sdk";
import { TextField } from "@localidad/design-system";
import { localPhone, normalizePhone } from "@localidad/site-kit";
import { LocationPicker } from "./LocationPicker";
import { orNull } from "./shared";

export const emptyProfile = {
  display_name: "",
  contact_name: "",
  contact_email: "",
  contact_phone: "",
  address: "",
  latitude: null as number | null,
  longitude: null as number | null,
};
export type Profile = typeof emptyProfile;

export const profileOf = (t: Tenant): Profile => ({
  display_name: t.display_name,
  contact_name: t.contact_name,
  contact_email: t.contact_email,
  contact_phone: t.contact_phone ? localPhone(t.contact_phone) : "",
  address: t.address,
  latitude: t.latitude,
  longitude: t.longitude,
});

export const profileInput = (p: Profile) => ({
  ...p,
  contact_phone: orNull(p.contact_phone) && normalizePhone(p.contact_phone),
});

export function ProfileFields({
  value,
  onChange,
}: {
  value: Profile;
  onChange: (p: Profile) => void;
}) {
  const text = (
    key: "display_name" | "contact_name" | "contact_email" | "contact_phone" | "address",
  ) => ({
    value: value[key],
    onChange: (e: { target: { value: string } }) => onChange({ ...value, [key]: e.target.value }),
  });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <TextField label="Nombre del negocio" required maxLength={120} {...text("display_name")} />
      <TextField label="Persona de contacto" required maxLength={120} {...text("contact_name")} />
      <TextField label="Correo de contacto" type="email" required {...text("contact_email")} />
      <TextField
        label="WhatsApp"
        type="tel"
        inputMode="tel"
        placeholder="099 123 4567"
        {...text("contact_phone")}
      />
      <TextField
        label="Dirección"
        fieldClass="sm:col-span-2"
        maxLength={200}
        {...text("address")}
      />
      <div className="sm:col-span-2">
        <LocationPicker
          latitude={value.latitude}
          longitude={value.longitude}
          onChange={(latitude, longitude) => onChange({ ...value, latitude, longitude })}
        />
      </div>
    </div>
  );
}
