import { ApiError, runtimeConfig } from "@localidad/api-sdk";
import { Button, Notice, Sheet, TextField, toast, useAction } from "@localidad/design-system";
import { useState, type FormEvent } from "react";
import { GoogleButton, googleProfile } from "./google";
import { useSession } from "./hooks";
import { normalizePhone } from "./phone";
import type { Account } from "./account";

/** Inicio de sesión del cliente: Google o un código al correo y, la primera vez, sus datos. */
export function SignInSheet({ session }: { session: Account }) {
  const { signInReason } = useSession(session);
  return (
    <Sheet
      open={signInReason !== null}
      title="Entra a tu cuenta"
      onClose={() => session.closeSignIn()}
    >
      {signInReason !== null && <SignInForm session={session} reason={signInReason} />}
    </Sheet>
  );
}

function SignInForm({ session, reason }: { session: Account; reason: string }) {
  const [step, setStep] = useState<"email" | "code" | "profile">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  // Token de Google mientras se completan los datos de una cuenta nueva.
  const [credential, setCredential] = useState("");
  const [resent, setResent] = useState(false);
  const { busy, error, run, setError } = useAction();

  const withGoogle = (token: string) =>
    void run(async () => {
      const google = googleProfile(token);
      try {
        await session.signInWithGoogle({ credential: token });
        toast(`Hola, ${session.customer!.name.split(" ")[0]}`);
      } catch (err) {
        if (!(err instanceof ApiError)) throw err;
        if (err.code === "profile_required") {
          setCredential(token);
          setEmail(google.email);
          setName(google.name);
          setStep("profile");
          return;
        }
        if (err.code !== "email_code_required") throw err;
        // Google no administra ese correo: se confirma con un código.
        setEmail(google.email);
        await session.sendCode(google.email);
        setCode("");
        setStep("code");
      }
    });

  const sendCode = async () => {
    const sent = await run(() => session.sendCode(email.trim()));
    if (sent) {
      setCode("");
      setStep("code");
    }
    return sent;
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (step === "email") return void sendCode();
    void run(async () => {
      try {
        const profile =
          step === "profile" ? { name: name.trim(), phone: normalizePhone(phone) } : {};
        if (credential) await session.signInWithGoogle({ credential, ...profile });
        else await session.verifyCode({ email: email.trim(), code, ...profile });
        toast(`Hola, ${session.customer!.name.split(" ")[0]}`);
      } catch (err) {
        if (step === "code" && err instanceof ApiError && err.code === "profile_required") {
          setStep("profile");
          return;
        }
        // El ingreso con Google venció mientras escribía: se empieza de nuevo.
        if (credential && err instanceof ApiError && err.code === "invalid_google") {
          setCredential("");
          setStep("email");
        }
        throw err;
      }
    });
  };

  return (
    <form onSubmit={submit} className="grid gap-4">
      {step === "email" && (
        <>
          <p className="text-muted">
            {reason} Sin contraseñas nuevas, y tu cuenta sirve en todos los negocios.
          </p>
          <GoogleButton getClientId={() => session.googleClientId()} onSignIn={withGoogle} />
          <TextField
            label="Correo"
            type="email"
            inputMode="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </>
      )}
      {step === "code" && (
        <>
          <p className="text-muted">
            Enviamos un código de 6 números a <strong className="text-ink">{email}</strong>. Vence
            en 10 minutos.
          </p>
          <TextField
            label="Código"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            autoFocus
            className="text-center text-2xl tracking-[0.4em]"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          />
        </>
      )}
      {step === "profile" && (
        <>
          <p className="text-muted">
            Es tu primera vez aquí. El negocio usará estos datos para contactarte.
          </p>
          <TextField
            label="Nombre"
            autoComplete="name"
            required
            autoFocus={!name}
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <TextField
            label="Celular con WhatsApp"
            type="tel"
            autoComplete="tel"
            required
            autoFocus={!!name}
            placeholder="099 123 4567"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </>
      )}
      {error && <Notice tone="bad">{error}</Notice>}
      {resent && !error && step === "code" && <Notice>Te enviamos otro código.</Notice>}
      <Button type="submit" busy={busy}>
        {{ email: "Enviar código", code: "Entrar", profile: "Crear cuenta" }[step]}
      </Button>
      {step === "email" && (
        <p className="text-center text-sm text-muted">
          <a className="underline" href={`${runtimeConfig().portalUrl}#/privacidad`}>
            Cómo cuidamos tus datos
          </a>
        </p>
      )}
      {step === "code" && (
        <div className="flex flex-wrap justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setStep("email");
              setError(undefined);
            }}
          >
            Cambiar correo
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={async () => setResent(await sendCode())}
          >
            Reenviar código
          </Button>
        </div>
      )}
    </form>
  );
}
