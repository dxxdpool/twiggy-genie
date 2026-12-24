/** The exact order a user was shown. Saved with the confirmation, then copied into the order. */
export type OrderSnapshot = {
  restaurant: { id: string; name: string };
  items: { dishId: string; name: string; price: number; quantity: number }[];
  total: number;
  address: string;
  prepMinutes: number;
  etaMinutes: number;
};

export const CONFIRMATION_LIFETIME_MS = 10 * 60 * 1000;
const LARGE_ORDER = 2000; // rupees

/** Why this total needs a second "yes". An empty list means one is enough. */
export function secondConfirmationReasons(total: number, budget: number | null): string[] {
  const reasons: string[] = [];
  if (total > LARGE_ORDER) reasons.push(`The total of Rs ${total} is above Rs ${LARGE_ORDER}.`);
  if (budget !== null && total > budget) reasons.push(`The total of Rs ${total} is over the budget of Rs ${budget}.`);
  return reasons;
}

export type OrderStatus = "PLACED" | "ACCEPTED" | "PREPARING" | "OUT_FOR_DELIVERY" | "DELIVERED" | "CANCELLED";

// Simulated orders run faster than real life: at 5, a 30-minute delivery takes 6 real minutes.
function simulationSpeed(): number {
  const speed = Number(process.env.SIMULATION_SPEED);
  return speed > 0 ? speed : 5;
}

type Timing = { placedAt: Date; cancelledAt: Date | null; snapshot: Pick<OrderSnapshot, "prepMinutes" | "etaMinutes"> };

/** Works out the status from the time since the order was placed. Nothing runs in the background. */
export function orderStatus(order: Timing, now = new Date()): { status: OrderStatus; minutesLeft: number } {
  if (order.cancelledAt) return { status: "CANCELLED", minutesLeft: 0 };
  const passed = ((now.getTime() - order.placedAt.getTime()) / 60_000) * simulationSpeed();
  const leavesAt = Math.max(order.snapshot.prepMinutes, 3);
  const arrivesAt = Math.max(order.snapshot.etaMinutes, leavesAt + 1);
  const minutesLeft = Math.max(0, Math.ceil(arrivesAt - passed));

  if (passed >= arrivesAt) return { status: "DELIVERED", minutesLeft };
  if (passed >= leavesAt) return { status: "OUT_FOR_DELIVERY", minutesLeft };
  if (passed >= 2) return { status: "PREPARING", minutesLeft };
  if (passed >= 1) return { status: "ACCEPTED", minutesLeft };
  return { status: "PLACED", minutesLeft };
}

/** An order can be cancelled until it leaves the restaurant. */
export function canCancel(status: OrderStatus): boolean {
  return status === "PLACED" || status === "ACCEPTED" || status === "PREPARING";
}
