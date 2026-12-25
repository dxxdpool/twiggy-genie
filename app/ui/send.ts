/** Sends JSON to our API. Returns null if it worked, or a message to show the user. */
export async function send(method: "POST" | "PATCH", path: string, body: unknown = {}): Promise<string | null> {
  try {
    const response = await fetch(path, { method, body: JSON.stringify(body) });
    if (response.ok) return null;
    const answer = await response.json();
    return answer.error?.message ?? "Something went wrong. Please try again.";
  } catch {
    return "Could not reach the server. Check your connection and try again.";
  }
}
