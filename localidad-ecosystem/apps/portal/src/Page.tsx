import type { ReactNode } from "react";

export function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-4">
      <h1 className="mb-2 text-4xl font-extrabold leading-[1.05] tracking-tight">{title}</h1>
      {children}
    </div>
  );
}
