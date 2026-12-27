import { useEffect } from "react";
import { Home } from "./pages/Home.tsx";
import { HousePage } from "./pages/House.tsx";
import { Join } from "./pages/Join.tsx";
import { NewHouse } from "./pages/New.tsx";
import { Phone } from "./pages/Phone.tsx";
import { Try } from "./pages/Try.tsx";
import { useRoute } from "./route.ts";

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
        {place === "try" ? <Try />
          : place === "phone" ? <Phone />
          : place === "new" ? <NewHouse />
          : place === "join" ? <Join key={id} link={id} />
          : place === "house" && /^\d{1,9}$/.test(id) ? <HousePage key={id} id={Number(id)} />
          : <Home />}
      </main>
      <footer className="flex flex-wrap justify-between gap-x-6 gap-y-1 border-t border-rule py-6 text-sm text-muted">
        <span>Runs on Stellar testnet. All money here is test money.</span>
        <a className="link" href="https://github.com/JUICEWRLD998/lumenhour">Source code</a>
      </footer>
    </div>
  );
}
