import { type DynamicToolUIPart, getToolName, type ToolUIPart } from "ai";
import type { z } from "zod";
import type { cartOutput, menuOutput, orderOutput, placeOutput, previewOutput, searchOutput } from "@/lib/mcp/outputs";
import { Icon } from "./line-icon";
import { MenuLine } from "./menu-line";
import { OrderCard } from "./order-card";

type Part = ToolUIPart | DynamicToolUIPart;
type ToolResult = { isError?: boolean; content?: { text?: string }[]; structuredContent?: unknown };

/** A finished preview or order gets a card. Everything else is one line in the list of steps. */
export function isCard(part: Part): boolean {
  const result = part.output as ToolResult | undefined;
  return ["preview_order", "place_order"].includes(getToolName(part)) && part.state === "output-available" && !!result && !result.isError;
}

/** The restaurant on the card, if the card shows a whole order. */
export function cardRestaurant(part: Part): string | undefined {
  const data = (part.output as ToolResult).structuredContent as { restaurant?: { name: string }; order?: { restaurant: { name: string } } };
  return data.restaurant?.name ?? data.order?.restaurant.name;
}

export function ToolStep({ part }: { part: Part }) {
  const name = getToolName(part);
  const result = part.output as ToolResult | undefined;
  if (part.state === "output-error") return <li className="refused"><Icon name="alert" />Could not finish this step</li>;
  if (!result) return <li>{WORKING[name] ?? "Working"}...</li>;
  if (result.isError) return <li className="refused"><Icon name="alert" />Not possible: {withoutCode(result.content?.[0]?.text)}</li>;
  return <li><Icon name="check" />{summary(name, part.input as Record<string, unknown>, result.structuredContent)}</li>;
}

export function ToolCard({ part, onYes }: { part: Part; onYes?: () => void }) {
  const data = (part.output as ToolResult).structuredContent;
  if (getToolName(part) === "preview_order") return <Preview preview={data as z.infer<typeof previewOutput>} onYes={onYes} />;
  return <Placed result={data as z.infer<typeof placeOutput>} onYes={onYes} />;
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
  cuisine: "in",
  diet: "diet",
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
    <div className="ticket">
      <h2>{preview.restaurant.name}</h2>
      <ul className="lines">
        {preview.items.map((item) => <MenuLine key={item.dishId} what={`${item.quantity} x ${item.name}`} price={item.price * item.quantity} />)}
        <MenuLine what="Total" price={preview.total} total />
      </ul>
      <p className="where"><Icon name="pin" /><span>{preview.address}, in about {preview.etaMinutes} minutes</span></p>
      {preview.warnings.map((warning) => <p key={warning} className="warning">{warning}</p>)}
      {onYes && <button type="button" onClick={onYes}>Yes, place it for Rs {preview.total}</button>}
    </div>
  );
}

function Placed({ result, onYes }: { result: z.infer<typeof placeOutput>; onYes?: () => void }) {
  if (result.placed && result.order) return <OrderCard order={result.order} />;
  return (
    <div className="ticket">
      <h2>Not ordered yet</h2>
      {result.reasons?.map((reason) => <p key={reason} className="warning">{reason}</p>)}
      {onYes && <button type="button" onClick={onYes}>Yes, still order for Rs {result.total}</button>}
    </div>
  );
}
