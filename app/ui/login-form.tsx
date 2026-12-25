"use client";

import { type FormEvent, useState } from "react";
import { send } from "./send";

export function LoginForm() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); // stop the browser's own way of sending forms
    const form = new FormData(event.currentTarget);
    setBusy(true);
    const problem = await send("POST", "/api/auth/login", {
      email: form.get("email"),
      password: form.get("password"),
    });
    if (problem === null) return window.location.assign("/");
    setError(problem);
    setBusy(false);
  }

  return (
    <form onSubmit={submit}>
      <label>
        Email
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <label>
        Password
        <input name="password" type="password" autoComplete="current-password" required />
      </label>
      {error && <p role="alert" className="error">{error}</p>}
      <button disabled={busy}>{busy ? "Logging in..." : "Log in"}</button>
    </form>
  );
}
