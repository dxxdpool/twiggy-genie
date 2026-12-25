import { isToolUIPart, isTextUIPart, type UIMessage } from "ai";

const word = (words: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${words})(?![\\p{L}\\p{N}])`, "iu");

const YES = word(
  "yes|yep|yeah|yup|ok|okay|sure|confirm|confirmed|go ahead|proceed|do it|place it|order it|place the order|place my order|" +
    "haan|haa|han|ha|ji|theek hai|thik hai|kar do|kardo|हाँ|हां|जी",
);
// A yes with any of these is not a clear yes: "yes, but make it two", "ok, wait", "ok?"
const NOT_A_CLEAR_YES = word(
  "no|not|nope|never|don['’]?t|do not|wait|stop|hold on|cancel|instead|but|change|swap|replace|add|remove|make it|" +
    "nahi|nahin|nai|mat|ruko|ruk|नहीं|मत|रुको",
);

export function isClearYes(text: string): boolean {
  return YES.test(text) && !NOT_A_CLEAR_YES.test(text) && !text.includes("?");
}

/**
 * Why place_order may not run now, or null if it may. The model does not get a say in this.
 * The messages are the ones the user sent us, so a preview made during this answer is not in them:
 * the user cannot have seen it yet, and their yes cannot be about it.
 */
export function whyNotPlace(messages: UIMessage[], confirmationId: string): string | null {
  const answer = messages.at(-1);
  if (latestConfirmationId(messages) !== confirmationId) {
    return "not_confirmed: The user has not answered this preview yet. Show it to them and wait for their yes.";
  }
  if (answer?.role !== "user" || !isClearYes(textOf(answer))) {
    return "not_confirmed: The user's last message is not a clear yes. Ask them to reply yes to place the order.";
  }
  return null;
}

export function textOf(message: UIMessage): string {
  return message.parts.filter(isTextUIPart).map((part) => part.text).join(" ");
}

/** The id from the newest preview, or from the newest order that asked for a second yes. */
function latestConfirmationId(messages: UIMessage[]): string | undefined {
  return messages
    .flatMap((message) => message.parts)
    .filter(isToolUIPart)
    .map((part) => (part.output as { structuredContent?: { confirmationId?: string } } | undefined)?.structuredContent)
    .findLast((result) => result?.confirmationId)?.confirmationId;
}
