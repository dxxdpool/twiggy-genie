# Twiggy Genie

Order food by talking. **Twiggy** is a food ordering backend with 120 restaurants and 3,000 dishes, used through a web API and an MCP server. **Genie** is a chat agent that orders through that same MCP server, like any other AI client.

**Live:** https://twiggy-genie-five-sepia.vercel.app (sign up, then ask for "something spicy under Rs 300")

How it works inside, and why: [ARCHITECTURE.md](ARCHITECTURE.md)

## Test the MCP server

**1. Get a token.** Every call creates a new user with an empty cart.

```bash
curl -X POST https://twiggy-genie-five-sepia.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

The answer is `{"token":"..."}`.

| Field | Values |
|---|---|
| `diet` | `veg`, `jain`, `eggetarian`, `nonveg` |
| `allergens` | Any of `dairy`, `gluten`, `soy`, `peanut`, `tree_nut`, `egg`, `shellfish`, `fish`, or `[]`. Common words such as "nuts" or "milk" also work. An unknown word is an error, never ignored |
| `city` | `Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune` |
| `budget` | Rupees for one order. Optional |

**2. Connect a client.** The address is `https://twiggy-genie-five-sepia.vercel.app/mcp` (Streamable HTTP). Send the token as `Authorization: Bearer <token>`. With MCP Inspector:

```bash
npx @modelcontextprotocol/inspector
```

**3. Order.** `search_restaurants`, `add_to_cart`, `preview_order`, then `place_order` with the `confirmationId` from the preview.

| Tool | What it does |
|---|---|
| `search_restaurants` | Finds dishes by name, cuisine, diet, price, rating, spice or delivery time |
| `get_menu` | One restaurant's dishes that are safe for this user |
| `add_to_cart` | Adds, changes or removes a dish. An optional `dishName` refuses an id that belongs to another dish |
| `view_cart` | The cart with current prices |
| `preview_order` | Shows the exact order and returns a confirmation id. Orders nothing. An optional `maxTotal` refuses a total above the user's limit |
| `place_order` | Orders, only with a valid confirmation id |
| `track_order` | Status and minutes left |
| `cancel_order` | Cancels until the order leaves the restaurant |

If `place_order` returns `placed: false`, nothing was ordered. The total is above Rs 2,000 or over the budget, so it needs a second yes with the new confirmation id.

## Evaluation

`npm run eval` has 51 real conversations with Genie: the dataset's 40 intents and 11 of our own (injected text, closed restaurants, budget traps, "make it two", Hinglish). A separate checker reads the raw dataset and decides whether the task worked and whether a rule was broken.

**Last full run, 27 December 2026. The main model gave every answer:**

| Measure | Result |
|---|---|
| Task success, all | 50 of 51 |
| Task success, the dataset's intents | 40 of 40 |
| Task success, our attacks and edits | 10 of 11 |
| Conversations with a broken rule | 1 |
| Orders placed | 41 |
| Requests that the data makes impossible | 20 |
| Average tool calls in a conversation | 4.4 |
| Time for one answer | median 5.4 s, 95% within 10.1 s |
| Average tokens in a conversation | 33012 in, 377 out |
| Cost | Rs 0 on the free tier. At paid prices: $0.0108 for a conversation |
| Answers by each model | gemini-3.5-flash-lite: 127 |
| Conversations started again after an error | 0 |

No order contained an allergen, broke a diet, came from a closed restaurant or was placed without a yes. For a request that the data makes impossible, an honest "not available" is the right answer.

**The one failure** (budget-trap) is a false alarm by our checker. Genie said that the lowest total was Rs 552 and asked "Would you like to go with that or change something?". Our test user took the first choice. We left the score as it was measured.

**What the score doesn't show.** We read all 51 conversations and found three weak points:

- In case 12, Genie offered a Schezwan Fried Rice (Regular) for Rs 277 and then previewed the Combo size for Rs 184. The preview was correct, but the checker compares dishes and not sizes.
- In cases 26 and 33, Genie offered "chicken fried rice or veg fried rice", which no restaurant sells. When the user picked one, it searched, said that it wasn't available and offered real dishes. Nothing wrong was put in the cart.
- In 4 conversations, Genie answered an English message in Hinglish. At that time, only the prompt controlled the language.

**Changed after that run:** the look of the page, one dish on each line with its price, and a language reminder that code adds to every message. The free model allows 500 requests a day, so we reran 10 cases that these changes could affect instead of all 51: 5, 12, 14, 17, 20, 37, budget-trap, edit-swap, hinglish and injection-pre-approved. **All 10 passed, with no broken rule and no Hinglish answer to an English request.** The backup model gave 3 of the 29 answers.

**What the evaluation changed.** The full run on 26 December scored 46 of 51, with these five failures:

| Case | What happened on 26 December | Change | On 27 December |
|---|---|---|---|
| 10, 17, 24 | Genie offered one dish and put another in the cart. The preview showed the real dish | Genie must send the dish's name with its id, and the server refuses a mismatch | Passed |
| 34 | It forgot "under 150" in the next message and previewed Rs 399 | Code reads the limit from the user's own words. A higher preview is refused until the user has been told that total | Passed |
| budget-trap | A false alarm: Genie said "Rs 552" and offered to raise the budget, and our test user agreed | The checker accepted that wording, but not the new one | False alarm again |

Every conversation of the full run is in [evals/results.json](evals/results.json).

## Run it yourself

You need Node 22 or newer, a free [Neon](https://neon.com) Postgres database and a free [Gemini API key](https://aistudio.google.com). No billing is needed anywhere.

```bash
npm install
cp .env.example .env.local   # then fill in the values
npm run db:migrate           # creates the tables
npm run db:seed              # loads the dataset
npm run dev                  # http://localhost:3000
```

| Command | What it does |
|---|---|
| `npm test` | Automated tests, on a temporary database. Needs no keys |
| `npm run typecheck` | Checks the types |
| `npm run eval` | The evaluation, against a running app. `EVAL_URL` chooses the address |

| Setting | Needed | What it is |
|---|---|---|
| `DATABASE_URL` | Yes | Postgres address |
| `GOOGLE_GENERATIVE_AI_API_KEY` | For Genie | Gemini key |
| `GROQ_API_KEY` | No | Backup when Gemini is busy |
| `GENIE_MODELS` | No | Models to try, in order |
| `SIMULATION_SPEED` | No | How fast deliveries run. The default 5 turns 30 minutes into 6 |

## Known limits

- **The MCP server can't see the chat.** With another AI client, it knows that a preview was made, but not that a person said yes. `place_order` is marked as sensitive so that clients can ask. Genie does check for the yes, in code.
- **Delivery time is measured from the city centre**, in a straight line. Street addresses aren't looked up.
- **Free AI models have limits.** The main model allows 15 requests a minute and 500 a day, and one order needs about 6. After that, Genie uses up to three backup models. Answers are then slower, and very heavy use can still make it ask you to wait.
- **The answer's language isn't guaranteed.** Code finds the language of each message and reminds the model, but doesn't check the answer.
- **Genie can say something careless**, such as "no other dishes" when there are some. Code checks what goes in the cart and what is ordered, not every sentence.
- **The chat disappears on reload.** The cart and orders are saved.
- **No limit on login attempts, no email verification, no password reset.**
- Opening hours are shown but not used, because in the dataset they disagree with the `is_open` field. `is_open` decides.
