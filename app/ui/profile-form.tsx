"use client";

import { type FormEvent, useState } from "react";
import { CITIES } from "@/lib/cities";
import { ALLERGENS } from "@/lib/rules/allergens";
import type { Diet } from "@/lib/rules/safety";
import { Icon } from "./line-icon";
import { allergenName, DIET_NAMES } from "./names";
import { send } from "./send";

type Profile = { address: string; city: string; diet: Diet; allergens: string[]; budget: number | null };

/** Creates an account when there is no profile yet, otherwise edits the profile. */
export function ProfileForm({ profile }: { profile?: Profile }) {
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const budget = form.get("budget");
    const details = {
      address: form.get("address"),
      city: form.get("city"),
      diet: form.get("diet"),
      allergens: form.getAll("allergens"), // every ticked box; an empty list if none
      budget: budget ? Number(budget) : null,
    };
    setBusy(true);
    setSaved(false);
    const problem = profile
      ? await send("PATCH", "/api/me", details)
      : await send("POST", "/api/auth/signup", {
          ...details,
          email: form.get("email"),
          password: form.get("password"),
        });
    if (problem === null && !profile) return window.location.assign("/");
    setError(problem);
    setSaved(problem === null);
    setBusy(false);
  }

  return (
    <form onSubmit={submit}>
      {!profile && (
        <>
          <label>
            Email
            <span className="field"><Icon name="mail" /><input name="email" type="email" autoComplete="email" required /></span>
          </label>
          <label>
            Password (at least 8 characters)
            <span className="field"><Icon name="lock" /><input name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required /></span>
          </label>
        </>
      )}
      <label>
        Delivery address
        <span className="field"><Icon name="pin" /><input name="address" autoComplete="street-address" minLength={5} maxLength={300} defaultValue={profile?.address} required /></span>
      </label>
      <label>
        City
        <select name="city" defaultValue={profile?.city ?? ""} required>
          <option value="" disabled>Choose a city</option>
          {CITIES.map((city) => <option key={city}>{city}</option>)}
        </select>
      </label>
      <label>
        Diet
        <select name="diet" defaultValue={profile?.diet ?? ""} required>
          <option value="" disabled>Choose a diet</option>
          {Object.entries(DIET_NAMES).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </select>
      </label>
      <fieldset>
        <legend>Allergies (leave empty if you have none)</legend>
        {ALLERGENS.map((allergen) => (
          <label key={allergen} className="tick">
            <input type="checkbox" name="allergens" value={allergen} defaultChecked={profile?.allergens.includes(allergen)} />
            {allergenName(allergen)}
          </label>
        ))}
      </fieldset>
      <label>
        Budget for one order, in rupees (optional)
        <input name="budget" type="number" min={1} max={1000000} step={1} defaultValue={profile?.budget ?? ""} />
      </label>
      {error && <p role="alert" className="error">{error}</p>}
      {saved && <p role="status" className="saved">Saved.</p>}
      <button disabled={busy}>{busy ? "Saving..." : profile ? "Save changes" : "Create account"}</button>
    </form>
  );
}
