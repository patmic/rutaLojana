import type { ReactNode } from "react";

export function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-4">
      <h1 data-page-title className="mb-2 text-4xl leading-none">
        {title}
      </h1>
      {children}
    </div>
  );
}
