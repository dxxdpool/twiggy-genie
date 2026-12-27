import type { UIMessage } from "ai";
import { textOf } from "./consent";

const HINDI = /\p{Script=Devanagari}/u;
// Common Hindi words in English letters. None of them is also an English word or part of a dish name.
const HINGLISH =
  /\b(?:bhai|bhaiya|yaar|kuch|kuchh|kya|kaun|kaunsa|kitna|kitne|kitni|koi|hai|hain|hoon|nahi|nahin|haan|haa|theek|thik|acch?a|acch?i|chahiye|chaiye|mangwa|mangwao|manga|mangao|dikhao|batao|bata|karo|kardo|karna|dedo|dena|lao|laao|bhejo|khana|teekha|tikha|meetha|sasta|jaldi|mujhe|mera|meri|mere|hume|aur|mein|wala|wali|andar|abhi|aaj|bhi|ke|ka|ki|ko|se|ji)\b/i;
// "yes", "ok" and "2" are the same in both, so they keep the language of the message before them.
const NEITHER = /^[\s\d.,!]*(?:(?:yes|yep|ok|okay|no|please|thanks)[\s\d.,!]*)*$/i;

export type Language = "English" | "Hinglish" | "Hindi";

/** The language of the user's latest message. A prompt alone kept slipping into Hinglish. */
export function userLanguage(messages: UIMessage[]): Language {
  const texts = messages.filter((m) => m.role === "user").map(textOf);
  const latest = texts.findLast((text) => !NEITHER.test(text)) ?? "";
  if (HINDI.test(latest)) return "Hindi";
  return HINGLISH.test(latest) ? "Hinglish" : "English";
}

const NOTE: Record<Language, string> = {
  English: "Answer in English only. No Hindi or Hinglish words, even if earlier answers used them.",
  Hinglish: "Answer in Hinglish: Hindi in English letters.",
  Hindi: "Answer in Hindi, in Devanagari letters.",
};

/**
 * Adds the language to the end of the user's latest message, only in what the model reads. The same
 * rule in the instructions was ignored: earlier Hinglish answers in the chat had more influence.
 */
export function withLanguageNote(messages: UIMessage[]): UIMessage[] {
  const latest = messages.at(-1);
  if (latest?.role !== "user") return messages;
  const note = `[App note: ${NOTE[userLanguage(messages)]}]`;
  return [...messages.slice(0, -1), { ...latest, parts: [...latest.parts, { type: "text", text: note }] }];
}

/** The model sometimes copies the note into its answer. */
export function withoutLanguageNote(text: string): string {
  return text.replace(/\s*\[App note:[^\]]*\]?/gi, "");
}
