"use client";

import { useEffect, useState } from "react";
import type { z } from "zod";
import type { cartOutput } from "@/lib/mcp/outputs";

type Cart = z.infer<typeof cartOutput>;

/** Always shows what the server has. Loads again whenever "reload" changes. */
export function CartPanel({ reload }: { reload: number }) {
  const [cart, setCart] = useState<Cart | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true; // false once a newer load has started, so an old answer cannot replace a new one
    fetch("/api/cart")
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("cart"))))
      .then((loaded: Cart) => {
        if (!current) return;
        setCart(loaded);
        setFailed(false);
      })
      .catch(() => current && setFailed(true));
    return () => {
      current = false;
    };
  }, [reload]);

  return (
    <aside className="cart" aria-label="Your cart">
      <h2>Your cart</h2>
      {failed && <p className="error">Could not load the cart.</p>}
      {!cart && !failed && <p className="muted">Loading...</p>}
      {cart?.items.length === 0 && <p className="muted">Nothing here yet.</p>}
      {cart && cart.items.length > 0 && (
        <>
          <strong>{cart.restaurant?.name}</strong>
          <ul>
            {cart.items.map((item) => (
              <li key={item.dishId}>{item.quantity} x {item.name}<span>Rs {item.lineTotal}</span></li>
            ))}
          </ul>
          <p className="total">Total<span>Rs {cart.total}</span></p>
          {cart.problems.map((problem) => <p key={problem} className="error">{problem}</p>)}
        </>
      )}
    </aside>
  );
}
