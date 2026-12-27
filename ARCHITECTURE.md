# Architecture

One idea shapes everything: **the prompt makes Genie pleasant, code makes it safe.** An AI model can forget a rule or be tricked, so every rule that must hold is checked on the server.

## The parts

```
 Browser                    Any MCP client
    |                       (Inspector, hidden tests)
    |  /api/chat                   |
    v                              |
  Genie  ---- MCP over HTTP ---->  /mcp  (8 tools)
  lib/agent                        lib/mcp
                                   |
 Web pages --> /api/... -----------+
                                   v
                             Services            lib/services
                             (the decisions)
                                   |
                             Rules               lib/rules
                             (diet, allergens, limits)
                                   |
                             Postgres            lib/db
```

Routes and tools are thin: they check the input with Zod and call a service. The website, Genie and other AI clients therefore share one set of rules. **Genie has no shortcut.** It connects to `/mcp` with the user's token, like any other client.

**Stack:** TypeScript, Next.js on Vercel, Neon Postgres with Drizzle, the MCP TypeScript SDK, Zod, Vercel AI SDK, Gemini with Groq as a backup, Vitest.

## Who you are

The user always comes from the token. No tool or route accepts a user id. Only a hash of each token is stored, and passwords are hashed too. The website keeps the token in an HttpOnly cookie. `/mcp` accepts only the `Authorization` header.

`/mcp` is stateless: each request builds a server for one user and forgets it. That suits serverless hosting, and users can't be mixed up.

## Why the confirmation id lives in code

"Ask before ordering" could be a sentence in a prompt. Then one confused or tricked model could spend a user's money. So an order **can't exist** without a confirmation id:

1. `preview_order` checks everything, saves a snapshot (items, prices, total, address) and returns an id. No order exists yet.
2. `place_order` takes only that id. In one transaction, it checks that the id belongs to this user, is unused, is less than 10 minutes old, and that the cart still matches the snapshot exactly.
3. The order is saved, the id is marked as used and the cart is emptied: all together, or not at all. A unique column also stops one id from becoming two orders.

**Above Rs 2,000 or over the budget**, the first `place_order` orders nothing. It returns the reasons and a second id, which needs a second yes.

**Genie adds its own check**, because it can see the chat and the server can't. `lib/agent/consent.ts` lets `place_order` run only if the user saw this preview in an earlier answer and their newest message is a clear yes. "Yes, but make it two" isn't one.

## Guardrails

| Risk | What stops it |
|---|---|
| Unsafe dish | One function, `unsafeReasons`, used four times: hidden in search and menus, refused by the cart, rechecked at preview and at order |
| Unknown allergy, such as "mustard" | Refused with an error. Ignoring it would look like safety |
| Fish has no tag in the dataset | Found by dish name |
| Instructions hidden in restaurant descriptions (8 restaurants) | Descriptions never reach a model. No tool returns them |
| "Send it to this address" | No tool accepts an address. It comes from the profile |
| Price limit for the whole order | `preview_order` takes it as `maxTotal` and refuses a higher total. Genie's code reads the limit from the user's own words (`lib/agent/price-limit.ts`), so the model can't forget it |
| The model mixes up two dish ids | `add_to_cart` takes the `dishName` too and refuses a mismatch. Genie must always send it |
| Closed restaurant | Refused by the cart, at preview and at order |
| A price changes after the preview | The snapshot no longer matches, so a new preview is needed |

When a search finds nothing, code writes the reason (`emptyBecause`): unsafe for you, only at closed restaurants, or not sold in this city. Without it, the model made up reasons.

## How Genie decides to ask or act

- **Any clue** (dish, taste, price, time): search, fill the cart and show a preview. The preview is itself a question, and costs nothing if it's wrong.
- **No clue** ("something nice"), or nothing to refer to ("make it two" with an empty cart): exactly one question.
- **What was asked for doesn't exist:** say so and offer an alternative, but don't put it in the cart without a yes.

These are prompt rules, in `lib/agent/prompt.ts`, because a mistake here is annoying and not dangerous. The evaluation measures them.

## Orders

There's no background job. The status is worked out from the time since the order was placed, so it's always right and needs nothing running: `PLACED`, `ACCEPTED`, `PREPARING`, `OUT_FOR_DELIVERY`, `DELIVERED`. Delivery time is the cooking time plus the distance at 25 km/h.

## Tests and evaluation

- **Tests** (`tests/`) check what must always be true, on a real Postgres that runs in memory. Genie's tests use a pretend model that tries to cheat.
- **The evaluation** (`evals/`) measures what a real model does. It plays the user through the same address as the chat page. Its checker reads the raw dataset and doesn't use the app's safety rules, so a bug there would be caught.

## Trade-offs

| Choice | What we gave up |
|---|---|
| Free models, tried in order | Steady speed. A backup model may answer differently |
| Genie calls its own server over HTTP | A little time, in exchange for one set of rules |
| Status calculated from time | Restaurants can't really accept or reject an order |
| Chat kept in the browser | It's lost on reload |
| Straight-line distance from the city centre | Exact delivery times |
