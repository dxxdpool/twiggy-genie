import type { ReactNode } from "react";

type Props = { what: ReactNode; note?: string; price: number | string; number?: string; total?: boolean };

/** One line of a menu or a bill: the dish, a dotted line, the price. */
export function MenuLine({ what, note, price, number, total }: Props) {
  return (
    <li className={total ? "line total" : "line"}>
      {number && <span className="number">{number}.</span>}
      <span className="what">{what}{note && <small>{note}</small>}</span>
      <span className="dots" aria-hidden="true" />
      <span className="price">Rs {price}</span>
    </li>
  );
}
