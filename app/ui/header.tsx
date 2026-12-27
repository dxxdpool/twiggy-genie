"use client";

import Link from "next/link";
import { Icon } from "./line-icon";
import { send } from "./send";

export function Header({ deliverTo }: { deliverTo?: string }) {
  async function logOut() {
    const problem = await send("POST", "/api/auth/logout");
    if (problem) alert(problem);
    else window.location.assign("/login");
  }

  return (
    <header className="bar">
      <Link href="/" className="brand">Twiggy Genie</Link>
      {deliverTo && <p className="to"><Icon name="pin" /><span>Delivering to {deliverTo}</span></p>}
      <nav>
        {deliverTo ? <Link href="/profile">Profile</Link> : <Link href="/">Back to chat</Link>}
        <button type="button" onClick={logOut}>Log out</button>
      </nav>
    </header>
  );
}
