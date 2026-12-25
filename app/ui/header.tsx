"use client";

import Link from "next/link";
import { send } from "./send";

export function Header() {
  async function logOut() {
    const problem = await send("POST", "/api/auth/logout");
    if (problem) alert(problem);
    else window.location.assign("/login");
  }

  return (
    <header>
      <Link href="/" className="brand">Twiggy Genie</Link>
      <nav>
        <Link href="/profile">Profile</Link>
        <button type="button" className="plain" onClick={logOut}>Log out</button>
      </nav>
    </header>
  );
}
