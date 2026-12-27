import { describe, expect, it } from "vitest";
import { besideCard, readReply } from "@/app/ui/reply-text";

describe("Genie's answer on the page", () => {
  it("turns a numbered list into menu lines", () => {
    expect(readReply("Here you go:\n1. Masala Dosa, Dosa Cafe 21 - Rs 92\n2. Kadai Paneer (Special) at Masala Kitchen 17 for Rs 1,228 (31 mins)\nWhich one?")).toEqual([
      { text: "Here you go:" },
      {
        offers: [
          { number: "1", dish: "Masala Dosa", note: "Dosa Cafe 21", price: "92" },
          { number: "2", dish: "Kadai Paneer (Special)", note: "Masala Kitchen 17, 31 mins", price: "1,228" },
        ],
      },
      { text: "Which one?" },
    ]);
  });
  it("also reads a list without numbers, with the odd spaces that some models write", () => {
    const [block] = readReply("Urban Junction\u202f109 – Chicken Kathi Roll\u202fRs\u202f92\nRoyal Darbar\u202f61 – Chicken Kathi Roll\u202fRs\u202f114");
    expect(block).toEqual({
      offers: [
        { number: undefined, dish: "Urban Junction\u202f109", note: "Chicken Kathi Roll", price: "92" },
        { number: undefined, dish: "Royal Darbar\u202f61", note: "Chicken Kathi Roll", price: "114" },
      ],
    });
  });
  it("leaves sentences alone", () => {
    for (const text of ["Masala Cafe 68: Veg Dum Biryani, total Rs 231. Shall I place it?", "Your order is placed for Rs 409.", "Vada Pav for Rs 92, or Dosa for Rs 114."]) {
      expect(readReply(text)).toEqual([{ text }]);
    }
  });
});

describe("next to a card with the order", () => {
  it.each([
    ["Chaat House 49\n2 Butter Chicken - Rs 368\nTotal: Rs 368\nDelivery in 36 minutes.\nShall I place it? Reply yes.", "Shall I place it? Reply yes."],
    ["Chaat House 49: 2 Butter Chicken, total Rs 368, delivery in 36 minutes. Shall I place it? Reply yes.", "Shall I place it? Reply yes."],
    ["The order from Chaat House 49 includes:\n- 2 Butter Chicken\nTotal: Rs 368\nShall I place it?", "Shall I place it?"],
    ["The Special is sold out, so I took the regular one. Total: Rs 368. Shall I place it?", "The Special is sold out, so I took the regular one. Shall I place it?"],
  ])("keeps only what the card does not say", (text, left) => expect(besideCard(text, "Chaat House 49")).toBe(left));
});
