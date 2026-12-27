"use client";

import { type CSSProperties, useEffect, useState } from "react";
import type { z } from "zod";
import type { orderOutput } from "@/lib/mcp/outputs";
import { MenuLine } from "./menu-line";
import { Scooter } from "./pictures";

type Order = z.infer<typeof orderOutput>;

const STAGES: [Order["status"], string][] = [
  ["PLACED", "Placed"],
  ["ACCEPTED", "Accepted"],
  ["PREPARING", "Cooking"],
  ["OUT_FOR_DELIVERY", "On the way"],
  ["DELIVERED", "Delivered"],
];
const CHECK_EVERY_MS = 10_000;

/** A placed order. It asks the server for the status until the food has arrived. */
export function OrderCard({ order: placed }: { order: Order }) {
  const [order, setOrder] = useState(placed);
  const over = order.status === "DELIVERED" || order.status === "CANCELLED";

  useEffect(() => {
    if (over) return;
    const timer = setInterval(async () => {
      const response = await fetch(`/api/orders/${placed.orderId}`).catch(() => null);
      if (response?.ok) setOrder(await response.json()); // if it fails, the old status stays until the next try
    }, CHECK_EVERY_MS);
    return () => clearInterval(timer);
  }, [placed.orderId, over]);

  const now = STAGES.findIndex(([status]) => status === order.status);
  return (
    <div className="ticket">
      <h2>{order.status === "CANCELLED" ? "Order cancelled" : order.status === "DELIVERED" ? "Delivered. Enjoy!" : `Arriving in ${order.minutesLeft} min`}</h2>
      {now >= 0 && (
        <div className="night road" style={{ "--way": now / (STAGES.length - 1) } as CSSProperties}><Scooter /></div>
      )}
      {now >= 0 && (
        <ol className="stages">
          {STAGES.map(([status, name], i) => (
            <li key={status} className={i < now || order.status === "DELIVERED" ? "done" : undefined} aria-current={i === now && !over ? "step" : undefined}>{name}</li>
          ))}
        </ol>
      )}
      <p className="muted">{order.restaurant.name}</p>
      <ul className="lines">
        {order.items.map((item) => <MenuLine key={item.dishId} what={`${item.quantity} x ${item.name}`} price={item.price * item.quantity} />)}
        <MenuLine what="Total" price={order.total} total />
      </ul>
    </div>
  );
}
