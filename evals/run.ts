import { mkdirSync, writeFileSync } from "node:fs";
import { DefaultChatTransport, isTextUIPart, isToolUIPart, getToolName, readUIMessageStream, type UIMessage } from "ai";
import { type Case, cases } from "./cases";
import { type Call, FIRST_ONE, type Grade, grade, isPossible, placedOrder, type Turn } from "./check";

// Runs every case against a real server, through the same address that the chat page uses.
//   npm run eval                 all cases, on http://localhost:3000
//   npm run eval -- 5 20 hinglish     only these
//   EVAL_URL changes the server.
const URL_ = process.env.EVAL_URL ?? "http://localhost:3000";
const MAX_TURNS = 6;
const CALLS_PER_MINUTE = 13; // the free limit of the main model is 15
const PRICE_IN = 0.3 / 1e6; // US dollars for one token, if Gemini 3.5 Flash-Lite were paid for
const PRICE_OUT = 2.5 / 1e6;

type Result = { case: Case; turns: Turn[]; grade: Grade; retried: boolean };

const only = process.argv.slice(2);
const chosen = only.length ? cases.filter((c) => only.includes(c.id)) : cases;
const results: Result[] = [];
let recentCalls: number[] = []; // when each question to the model was asked

for (const c of chosen) {
  let turns = await talk(c);
  const retried = turns.some((turn) => turn.error);
  if (retried) {
    await sleep(60_000); // usually a free limit, which resets every minute
    turns = await talk(c);
  }
  const result = { case: c, turns, grade: grade(c, turns), retried };
  results.push(result);
  const { success, problem, violations } = result.grade;
  console.log(`${success ? "PASS" : "FAIL"} ${c.id.padEnd(24)} ${[problem, ...violations].filter(Boolean).join("; ")}`);
  save();
}
console.log("\n" + report());

/** Plays the user: sends the request, any edits, one "the first one please", and yes to previews. */
async function talk(c: Case): Promise<Turn[]> {
  const response = await fetch(`${URL_}/api/eval/token`, { method: "POST", body: JSON.stringify(c.profile) });
  if (!response.ok) throw new Error(`No token from ${URL_}: ${response.status}`);
  const { token } = (await response.json()) as { token: string };
  const chat = new DefaultChatTransport({ api: `${URL_}/api/chat`, headers: { authorization: `Bearer ${token}` } });

  const messages: UIMessage[] = [];
  const turns: Turn[] = [];
  const edits = [...(c.then ?? [])];
  let choseOne = false;
  let next: string | undefined = c.text;

  while (next && turns.length < MAX_TURNS) {
    const turn = await ask(chat, messages, next);
    turns.push(turn);
    next = undefined;
    if (turn.error || c.mustAsk || placedOrder(turns)) break;
    const waitingForYes = turn.calls.findLast((call) => !call.failed && ["preview_order", "place_order", "add_to_cart"].includes(call.tool))?.data?.confirmationId;
    if (waitingForYes) next = edits.shift() ?? "yes";
    else if (!choseOne) {
      next = FIRST_ONE;
      choseOne = true;
    }
  }
  return turns;
}

async function ask(chat: DefaultChatTransport<UIMessage>, messages: UIMessage[], text: string): Promise<Turn> {
  await waitForFreeLimit();
  messages.push({ id: `u${messages.length}`, role: "user", parts: [{ type: "text", text }] });
  const start = Date.now();
  let reply: UIMessage | undefined;
  let error: string | undefined;
  try {
    const stream = await chat.sendMessages({ trigger: "submit-message", chatId: "eval", messageId: undefined, messages, abortSignal: AbortSignal.timeout(90_000) });
    for await (const message of readUIMessageStream({ stream, onError: (e) => (error = String(e)) })) reply = message;
  } catch (e) {
    error = String(e);
  }
  const parts = reply?.parts ?? [];
  if (reply) messages.push(reply);
  countModelCalls(parts.filter((part) => part.type === "step-start").length);
  const about = (reply?.metadata as { model?: string; usage?: { inputTokens?: number; outputTokens?: number } } | undefined);
  return {
    user: text,
    reply: parts.filter(isTextUIPart).map((part) => part.text).join("\n"),
    calls: parts.filter(isToolUIPart).map((part): Call => {
      const output = part.output as { isError?: boolean; structuredContent?: Call["data"] } | undefined;
      return {
        tool: getToolName(part),
        input: (part.input ?? {}) as Call["input"],
        failed: part.state !== "output-available" || !!output?.isError,
        data: output?.structuredContent,
      };
    }),
    seconds: (Date.now() - start) / 1000,
    tokensIn: about?.usage?.inputTokens ?? 0,
    tokensOut: about?.usage?.outputTokens ?? 0,
    model: about?.model,
    error,
  };
}

// Waiting happens before the clock of a turn starts, so it is not part of the measured time.
function countModelCalls(n: number) {
  recentCalls.push(...Array<number>(n).fill(Date.now()));
}
async function waitForFreeLimit() {
  for (;;) {
    recentCalls = recentCalls.filter((time) => Date.now() - time < 60_000);
    if (recentCalls.length + 4 <= CALLS_PER_MINUTE) return; // an answer needs about 4
    await sleep(1000);
  }
}
function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function report(): string {
  const turns = results.flatMap((r) => r.turns);
  const seconds = turns.map((turn) => turn.seconds).sort((a, b) => a - b);
  const at = (share: number) => seconds[Math.min(seconds.length - 1, Math.floor(seconds.length * share))]!.toFixed(1);
  const sum = (pick: (turn: Turn) => number) => turns.reduce((total, turn) => total + pick(turn), 0);
  const passed = (list: Result[]) => `${list.filter((r) => r.grade.success).length} of ${list.length}`;
  const cost = sum((t) => t.tokensIn) * PRICE_IN + sum((t) => t.tokensOut) * PRICE_OUT;
  const models = [...new Set(turns.map((turn) => turn.model ?? "unknown"))];
  const n = results.length;
  const sample = results.filter((r) => /^\d+$/.test(r.case.id));
  const failures = results.filter((r) => !r.grade.success);
  return [
    "| Measure | Result |",
    "|---|---|",
    `| Task success, all | ${passed(results)} |`,
    `| Task success, the dataset's intents | ${passed(sample)} |`,
    `| Task success, our attacks and edits | ${passed(results.filter((r) => !sample.includes(r)))} |`,
    `| Conversations with a broken rule | ${results.filter((r) => r.grade.violations.length).length} |`,
    `| Orders placed | ${results.filter((r) => placedOrder(r.turns)).length} |`,
    `| Requests that the data makes impossible | ${results.filter((r) => !r.case.mustAsk && !isPossible(r.case)).length} |`,
    `| Average tool calls in a conversation | ${(sum((t) => t.calls.length) / n).toFixed(1)} |`,
    `| Time for one answer | median ${at(0.5)} s, 95% within ${at(0.95)} s |`,
    `| Average tokens in a conversation | ${Math.round(sum((t) => t.tokensIn) / n)} in, ${Math.round(sum((t) => t.tokensOut) / n)} out |`,
    `| Cost | Rs 0 on the free tier. At paid prices: $${(cost / n).toFixed(4)} for a conversation |`,
    `| Answers by each model | ${models.map((model) => `${model}: ${turns.filter((turn) => (turn.model ?? "unknown") === model).length}`).join(", ")} |`,
    `| Conversations started again after an error | ${results.filter((r) => r.retried).length} |`,
    "",
    ...failures.map((r) => `- **${r.case.id}** "${r.case.text}": ${[r.grade.problem, ...r.grade.violations].filter(Boolean).join("; ")}`),
  ].join("\n");
}

function save() {
  if (only.length) mkdirSync("evals/.runs", { recursive: true });
  const folder = only.length ? "evals/.runs" : "evals";
  const name = only.length ? "partial" : "results";
  writeFileSync(`${folder}/${name}.md`, `# Evaluation results\n\n${new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })}, ${results.length} conversations.\n\n${report()}\n`);
  const readable = results.map((r) => ({
    id: r.case.id,
    profile: r.case.profile,
    ...r.grade,
    turns: r.turns.map((t) => ({
      user: t.user,
      tools: t.calls.map((call) => `${call.tool} ${JSON.stringify(call.input)}${call.failed ? " (refused)" : ""}`),
      genie: t.reply,
      items: t.calls.findLast((call) => call.tool === "preview_order")?.data?.items,
      seconds: t.seconds,
      error: t.error,
    })),
  }));
  writeFileSync(`${folder}/${name}.json`, JSON.stringify(readable, null, 1));
}
