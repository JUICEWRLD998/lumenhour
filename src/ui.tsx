import { type ReactNode } from "react";

export function Figure({ name, children, note }: { name: string; children: ReactNode; note?: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-muted">{name}</dt>
      <dd className="num m-0 text-2xl font-medium tracking-tight">{children}</dd>
      {note && <dd className="m-0 text-sm text-muted">{note}</dd>}
    </div>
  );
}

export function Problem({ children }: { children: ReactNode }) {
  return <p role="alert" className="border-l-2 border-error py-1 pl-3 text-error">{children}</p>;
}

/** A link to the public record of a transaction. */
export function Receipt({ href, children = "Receipt" }: { href: string; children?: ReactNode }) {
  return <a className="link" href={href} target="_blank" rel="noreferrer">{children}</a>;
}
