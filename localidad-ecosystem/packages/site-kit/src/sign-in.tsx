import { ApiError, runtimeConfig } from "@localidad/api-sdk";
import { Button, Notice, Sheet, TextField, toast, useAction } from "@localidad/design-system";
import { useState, type FormEvent } from "react";
import { GoogleButton, googleProfile } from "./google";
import { useSession } from "./hooks";
import { normalizePhone } from "./phone";
import type { Account } from "./account";

/** Largo mínimo de la contraseña de un cliente; el servidor también lo exige. */
export const MIN_PASSWORD = 8;

/** Inicio de sesión del cliente: Google, o correo y contraseña. */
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

type Step = "login" | "register" | "recover" | "sent" | "profile";

const action: Record<Step, string> = {
  login: "Entrar",
  register: "Crear cuenta",
  recover: "Enviar correo",
  sent: "Ya la acepté, entrar",
  profile: "Crear cuenta",
};

function SignInForm({ session, reason }: { session: Account; reason: string }) {
  const [step, setStep] = useState<Step>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  // Token de Google mientras se completan los datos de una cuenta nueva.
  const [credential, setCredential] = useState("");
  const [resent, setResent] = useState(false);
  const { busy, error, run, setError } = useAction();

  const go = (to: Step) => {
    setStep(to);
    setResent(false);
    setError(undefined);
  };
  const hello = () => toast(`Hola, ${session.customer!.name.split(" ")[0]}`);
  const isCode = (err: unknown, code: string) => err instanceof ApiError && err.code === code;

  const withGoogle = (token: string) =>
    void run(async () => {
      const google = googleProfile(token);
      try {
        await session.signInWithGoogle({ credential: token });
        hello();
      } catch (err) {
        if (isCode(err, "profile_required")) {
          setCredential(token);
          setEmail(google.email);
          setName(google.name);
          setStep("profile");
          return;
        }
        // Google no administra ese correo: se crea la cuenta con una contraseña.
        if (isCode(err, "password_required")) {
          setEmail(google.email);
          setStep("register");
        }
        throw err;
      }
    });

  // Sin contraseña escrita, la elige al abrir el enlace del correo.
  const send = () =>
    password ? session.register({ email: email.trim(), password }) : session.recover(email.trim());

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      if (step === "register" || step === "recover") {
        await send();
        setStep("sent");
        return;
      }
      try {
        if (step === "profile") {
          await session.signInWithGoogle({
            credential,
            name: name.trim(),
            phone: normalizePhone(phone),
          });
        } else await session.signIn({ email: email.trim(), password });
        hello();
      } catch (err) {
        if (step === "login" && isCode(err, "email_unconfirmed")) setStep("sent");
        // El ingreso con Google venció mientras escribía: se empieza de nuevo.
        if (step === "profile" && isCode(err, "invalid_google")) setStep("login");
        throw err;
      }
    });
  };

  const emailField = (
    <TextField
      label="Correo"
      type="email"
      inputMode="email"
      autoComplete="email"
      required
      value={email}
      onChange={(e) => setEmail(e.target.value)}
    />
  );
  return (
    <form onSubmit={submit} className="grid gap-4">
      {step === "login" && (
        <>
          <p className="text-muted">{reason} Tu cuenta sirve en todos los negocios.</p>
          <GoogleButton getClientId={() => session.googleClientId()} onSignIn={withGoogle} />
          {emailField}
          <TextField
            label="Contraseña"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </>
      )}
      {step === "register" && (
        <>
          <p className="text-muted">
            Te enviaremos un correo para aceptar tu cuenta. Es una sola vez.
          </p>
          {emailField}
          <TextField
            label="Crea una contraseña"
            hint={`Mínimo ${MIN_PASSWORD} caracteres.`}
            type="password"
            autoComplete="new-password"
            required
            minLength={MIN_PASSWORD}
            maxLength={72}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </>
      )}
      {step === "recover" && (
        <>
          <p className="text-muted">Te enviaremos un enlace para elegir una contraseña nueva.</p>
          {emailField}
        </>
      )}
      {step === "sent" && (
        <p>
          Enviamos un correo a <strong>{email.trim()}</strong>. Abre el enlace para{" "}
          {password ? "aceptar tu cuenta" : "elegir tu contraseña"}. Vence en 24 horas.
        </p>
      )}
      {step === "profile" && (
        <>
          <p className="text-muted">
            Es tu primera vez aquí. El negocio usará estos datos para contactarte.
          </p>
          <ProfileFields name={name} phone={phone} setName={setName} setPhone={setPhone} />
        </>
      )}
      {error && <Notice tone="bad">{error}</Notice>}
      {resent && !error && <Notice>Te enviamos otro correo.</Notice>}
      {(step !== "sent" || password) && (
        <Button type="submit" busy={busy}>
          {action[step]}
        </Button>
      )}
      {step === "login" && (
        <>
          <Button variant="secondary" onClick={() => go("register")}>
            Crear cuenta
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setPassword("");
              go("recover");
            }}
          >
            Olvidé mi contraseña
          </Button>
        </>
      )}
      {(step === "register" || step === "recover") && (
        <Button variant="ghost" size="sm" onClick={() => go("login")}>
          Ya tengo cuenta
        </Button>
      )}
      {step === "sent" && (
        <div className="flex flex-wrap justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={() => go("login")}>
            Volver a entrar
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={async () => setResent(await run(send))}
          >
            Reenviar correo
          </Button>
        </div>
      )}
      {(step === "login" || step === "register") && (
        <p className="text-center text-sm text-muted">
          <a className="underline" href={`${runtimeConfig().portalUrl}#/privacidad`}>
            Cómo cuidamos tus datos
          </a>
        </p>
      )}
    </form>
  );
}

export function ProfileFields({
  name,
  phone,
  setName,
  setPhone,
}: {
  name: string;
  phone: string;
  setName: (v: string) => void;
  setPhone: (v: string) => void;
}) {
  return (
    <>
      <TextField
        label="Nombre"
        autoComplete="name"
        required
        maxLength={120}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <TextField
        label="Celular con WhatsApp"
        type="tel"
        autoComplete="tel"
        required
        placeholder="099 123 4567"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
      />
    </>
  );
}
