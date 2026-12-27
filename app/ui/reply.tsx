import { MenuLine } from "./menu-line";
import { readReply } from "./reply-text";

/** What Genie says. Dishes become menu lines, and prices inside sentences stand out. */
export function Reply({ text }: { text: string }) {
  if (!text.trim()) return null;
  return (
    <div className="reply">
      {readReply(text).map((block, i) =>
        "offers" in block ? (
          <ul key={i} className="lines">
            {block.offers.map((offer, j) => <MenuLine key={j} number={offer.number} what={offer.dish} note={offer.note} price={offer.price} />)}
          </ul>
        ) : (
          <p key={i}>
            {block.text.split(/((?:Rs\.?|₹)\s*\d+(?:,\d+)*)/).map((piece, j) => (j % 2 ? <span key={j} className="money">{piece}</span> : piece))}
          </p>
        ),
      )}
    </div>
  );
}
