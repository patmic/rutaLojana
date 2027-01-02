import type { AdminContext } from "@localidad/site-kit/admin";
import { PasswordForm } from "../PasswordForm";
import { Title } from "../shared";

export function Password({ ctx }: { ctx: AdminContext }) {
  return (
    <div className="grid max-w-xl grid-cols-1 gap-5">
      <Title>Mi cuenta</Title>
      <PasswordForm ctx={ctx} />
    </div>
  );
}
