import { type DynamicToolUIPart, getToolName, type ToolUIPart } from "ai";
import type { z } from "zod";
import type { cartOutput, menuOutput, orderOutput, placeOutput, previewOutput, searchOutput } from "@/lib/mcp/outputs";

type Part = ToolUIPart | DynamicToolUIPart;
type ToolResult = { isError?: boolean; content?: { text?: string }[]; structuredContent?: unknown };

/** One line per tool Genie used, and a card when there is something to say yes to. */
export function ToolStep({ part, onYes }: { part: Part; onYes?: () => void }) {
  const name = getToolName(part);
  const result = part.output as ToolResult | undefined;
  if (part.state === "output-error") return <p className="step">Could not finish this step</p>;
  if (!result) return <p className="step">{WORKING[name] ?? "Working"}...</p>;
  if (result.isError) return <p className="step">Not possible: {withoutCode(result.content?.[0]?.text)}</p>;

  const data = result.structuredContent;
  if (name === "preview_order") return <Preview preview={data as z.infer<typeof previewOutput>} onYes={onYes} />;
  if (name === "place_order") return <Placed result={data as z.infer<typeof placeOutput>} onYes={onYes} />;
  return <p className="step">{summary(name, part.input as Record<string, unknown>, data)}</p>;
}

const WORKING: Record<string, string> = {
  search_restaurants: "Searching",
  get_menu: "Reading a menu",
  add_to_cart: "Changing the cart",
  view_cart: "Looking at the cart",
  preview_order: "Preparing a preview",
  place_order: "Placing the order",
  track_order: "Checking the order",
  cancel_order: "Cancelling the order",
};

function summary(name: string, input: Record<string, unknown>, data: unknown): string {
  if (name === "search_restaurants") {
    const found = data as z.infer<typeof searchOutput>;
    const filters = Object.entries(input).map(([key, value]) => `${FILTERS[key] ?? key} ${value}`).join(", ");
    return `Searched ${filters || "all dishes"}: ${count(found.totalRestaurants, "restaurant")}${hidden(found.hiddenUnsafeDishes)}`;
  }
  if (name === "get_menu") {
    const menu = data as z.infer<typeof menuOutput>;
    return `Read the menu of ${menu.restaurant.name}: ${count(menu.dishes.length, "dish", "dishes")}${hidden(menu.hiddenUnsafeDishes)}`;
  }
  if (name === "add_to_cart" || name === "view_cart") {
    const cart = data as z.infer<typeof cartOutput>;
    const items = cart.items.map((item) => `${item.quantity} x ${item.name}`).join(", ");
    return `${name === "view_cart" ? "Looked at the cart" : "Changed the cart"}: ${items || "empty"}`;
  }
  const order = data as z.infer<typeof orderOutput>;
  return `Order ${order.orderId}: ${order.status.toLowerCase().replaceAll("_", " ")}`;
}

const FILTERS: Record<string, string> = {
  dish: "for",
  restaurant: "at",
  maxPrice: "up to Rs",
  minRating: "rating from",
  minSpice: "spice from",
  maxSpice: "spice up to",
  maxEtaMinutes: "minutes up to",
  excludeAllergens: "without",
  sortBy: "sorted by",
};

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const hidden = (n: number) => (n > 0 ? ` (${n} unsafe for you, hidden)` : "");
const withoutCode = (text = "please try again.") => text.replace(/^[a-z_]+: /, "");

// The card shows the server's own numbers, so it is right even if the model writes something wrong.
function Preview({ preview, onYes }: { preview: z.infer<typeof previewOutput>; onYes?: () => void }) {
  return (
    <div className="card">
      <strong>{preview.restaurant.name}</strong>
      <ul>
        {preview.items.map((item) => (
          <li key={item.dishId}>{item.quantity} x {item.name}<span>Rs {item.price * item.quantity}</span></li>
        ))}
      </ul>
      <p className="total">Total<span>Rs {preview.total}</span></p>
      <p className="muted">To {preview.address}, in about {preview.etaMinutes} minutes</p>
      {preview.warnings.map((warning) => <p key={warning} className="warning">{warning}</p>)}
      {onYes && <button type="button" onClick={onYes}>Yes, place it</button>}
    </div>
  );
}

function Placed({ result, onYes }: { result: z.infer<typeof placeOutput>; onYes?: () => void }) {
  if (result.placed) {
    return <p className="card placed">Order placed: {result.order?.orderId}, Rs {result.order?.total}</p>;
  }
  return (
    <div className="card">
      <strong>Not ordered yet</strong>
      {result.reasons?.map((reason) => <p key={reason} className="warning">{reason}</p>)}
      {onYes && <button type="button" onClick={onYes}>Yes, order for Rs {result.total}</button>}
    </div>
  );
}
