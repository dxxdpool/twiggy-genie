export type Offer = { number?: string; dish: string; note?: string; price: string };
export type Block = { text: string } | { offers: Offer[] };

const PRICE = String.raw`(?:Rs\.?|₹)\s*(\d[\d,]*)`;
const START = String.raw`^\s*(?:(\d+)[.)]|[-•*–])\s+`;
// "1. Masala Dosa, Dosa Cafe 21 - Rs 92 (25 mins)". The price may be followed by a short note.
const LISTED = new RegExp(String.raw`${START}(.+?)[\s,:(–—-]*(?:\b(?:for|at|total)\b)?\s*${PRICE}\)?\s*(.{0,40})$`, "i");
// "Urban Junction 109 – Chicken Kathi Roll Rs 92": no number in front, so the price must end the line.
const PLAIN = new RegExp(String.raw`^\s*()(.{3,80}?)[\s,:–—-]*(?:\bfor\b)?\s*${PRICE}()\.?\s*$`, "i");

/** Splits Genie's answer into sentences and dishes with a price, so that prices can line up. */
export function readReply(text: string): Block[] {
  const blocks: Block[] = [];
  const lines = text.split("\n");
  lines.forEach((line, i) => {
    if (!line.trim()) return;
    const nextTo = PLAIN.test(lines[i - 1] ?? "") || PLAIN.test(lines[i + 1] ?? "");
    const found = line.match(LISTED) ?? (nextTo ? line.match(PLAIN) : null);
    const last = blocks.at(-1);
    // Two prices in one line, or a question, is a sentence and not a menu line.
    if (!found || line.includes("?") || line.match(new RegExp(PRICE, "gi"))!.length > 1) {
      blocks.push({ text: line.trim() });
      return;
    }
    const [, number, name, price, after] = found as unknown as string[];
    const [dish, ...rest] = name!.split(/\s+(?:at|from)\s+|,\s+|\s+[–—-]\s+|:\s+/);
    const extra = after!.replace(/^[\s.,(–—-]+|[\s.)]+$/g, "");
    const offer: Offer = { number: number || undefined, dish: dish!, note: [...rest, extra].filter(Boolean).join(", ") || undefined, price: price! };
    if (last && "offers" in last) last.offers.push(offer);
    else blocks.push({ offers: [offer] });
  });
  return blocks;
}

/**
 * What is left to say next to a card. The card already shows the restaurant, dishes, prices and delivery
 * time from the server, so sentences that only repeat those are left out.
 */
export function besideCard(text: string, restaurant: string): string {
  return text
    .split(/\n|(?<=[.!?])\s+(?=\S)/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence && !repeatsCard(sentence, restaurant))
    .join(" ");
}

function repeatsCard(sentence: string, restaurant: string): boolean {
  const onlyName = sentence.replace(/^from\s+/i, "").replace(/[:.,]+$/, "").toLowerCase() === restaurant.toLowerCase();
  return onlyName || sentence.endsWith(":") || new RegExp(PRICE, "i").test(sentence) || /^(?:[-•*]|\d+[.)x ])\s*\S/.test(sentence) || /^(?:delivery|arriv|it will arrive|total)\b/i.test(sentence);
}
