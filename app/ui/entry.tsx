import Link from "next/link";
import type { ReactNode } from "react";
import { Scooter } from "./pictures";

/** The page around logging in and signing up: a picture beside the form, or above it on a phone. */
export function Entry({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <div className="entry">
      <div className="entry-side">
        <Link href="/" className="brand">Twiggy Genie</Link>
        <div className="night"><Scooter /></div>
        <p>Say what you feel like eating. Genie finds it, checks it against your diet and allergies, and asks before it orders.</p>
      </div>
      <main className="page">
        <h1>{title}</h1>
        {children}
      </main>
    </div>
  );
}
