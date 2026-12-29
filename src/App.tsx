import { Suspense, lazy, useEffect } from "react";
import { CONTRACT, contractLink } from "../lib/links.ts";
import { Home } from "./pages/Home.tsx";
import { useRoute } from "./route.ts";

const HousePage = lazy(() => import("./pages/House.tsx").then((m) => ({ default: m.HousePage })));
const Join = lazy(() => import("./pages/Join.tsx").then((m) => ({ default: m.Join })));
const NewHouse = lazy(() => import("./pages/New.tsx").then((m) => ({ default: m.NewHouse })));
const Phone = lazy(() => import("./pages/Phone.tsx").then((m) => ({ default: m.Phone })));
const Try = lazy(() => import("./pages/Try.tsx").then((m) => ({ default: m.Try })));

const PLACES = [["phone", "Phone"], ["new", "New house"], ["try", "Try it"]] as const;

export function App() {
  const [place = "", id = ""] = useRoute();
  useEffect(() => void scrollTo(0, 0), [place, id]);
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-4 sm:px-8">
      <header className="flex h-16 items-center justify-between gap-4 border-b border-rule">
        <a href="#/" className="flex items-center gap-2 py-2 font-semibold no-underline">
          <img src="/icon.svg" alt="" className="size-6" /> Lumenhour
        </a>
        <nav className="flex gap-1 text-sm sm:gap-3 sm:text-base">
          {PLACES.map(([to, name]) => (
            <a key={to} href={`#/${to}`} aria-current={place === to ? "page" : undefined}
              className="rounded-md px-2 py-3 whitespace-nowrap text-muted no-underline hover:text-ink aria-[current]:font-medium aria-[current]:text-ink">
              {name}
            </a>
          ))}
        </nav>
      </header>
      <main className="flex-1 py-8 sm:py-12">
        <Suspense fallback={<p className="text-muted">Loading</p>}>
          {place === "try" ? <Try />
            : place === "phone" ? <Phone />
            : place === "new" ? <NewHouse />
            : place === "join" ? <Join key={id} link={id} />
            : place === "house" && /^\d{1,9}$/.test(id) ? <HousePage key={id} id={Number(id)} />
            : <Home />}
        </Suspense>
      </main>
      <footer className="flex flex-wrap justify-between gap-x-6 gap-y-1 border-t border-rule py-6 text-sm text-muted">
        <span>Runs on Stellar testnet. All money here is test money.</span>
        <span className="flex gap-5">
          <a className="link" href={contractLink(CONTRACT)} target="_blank" rel="noreferrer">Contract</a>
          <a className="link" href="https://github.com/JUICEWRLD998/lumenhour">Source code</a>
        </span>
      </footer>
    </div>
  );
}
