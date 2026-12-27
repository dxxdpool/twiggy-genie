import type { UIMessage } from "ai";
import { textOf } from "./consent";

// "under 300", "less than Rs 1,500", "300 ke andar", "300 se kam". Not "under 30 minutes" or "under 200 each".
const AMOUNT = String.raw`(?:rs\.?|inr|₹)?\s*(\d[\d,]*)(?![\d,]*\d)`;
const NOT_A_TOTAL = String.raw`(?!\s*(?:rs\.?|rupees)?\s*(?:min|hour|hr|km|each|per\b|cal|a (?:dish|plate|portion)))`;
const LIMITS = [
  new RegExp(String.raw`\b(?:under|below|within|less than|not more than|no more than|at most|up ?to|max(?:imum)?)\s+${AMOUNT}${NOT_A_TOTAL}`, "gi"),
  new RegExp(String.raw`${AMOUNT}\s*(?:rs\.?|rupees|rupaye)?\s*(?:ke andar|se kam|tak)\b`, "gi"),
];

/** The newest price limit in the user's own words. The model doesn't get to forget it. */
export function statedLimit(messages: UIMessage[]): number | undefined {
  for (const message of messages.filter((m) => m.role === "user").reverse()) {
    const found = LIMITS.flatMap((limit) => [...textOf(message).matchAll(limit)]).sort((a, b) => a.index - b.index);
    if (found.length) return Number(found.at(-1)![1]!.replaceAll(",", ""));
  }
}

/** Has Genie's last answer named this exact total? Then the user knew it when they went on. */
export function hasSeenTotal(messages: UIMessage[], total: number): boolean {
  const answer = messages.findLast((m) => m.role === "assistant");
  return !!answer && new RegExp(String.raw`\b${total}\b`).test(textOf(answer).replace(/(\d),(?=\d)/g, "$1"));
}
