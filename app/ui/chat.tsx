"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, isToolUIPart, type UIMessage } from "ai";
import { type FormEvent, useEffect, useRef, useState } from "react";
import type { Diet } from "@/lib/rules/safety";
import { CartPanel } from "./cart-panel";
import { Icon } from "./line-icon";
import { Plate } from "./pictures";
import { allergenName, DIET_NAMES } from "./names";
import { Reply } from "./reply";
import { besideCard } from "./reply-text";
import { cardRestaurant, isCard, ToolCard, ToolStep } from "./tool-step";

const IDEAS = ["Something spicy under Rs 300", "A light lunch in 30 minutes", "Biryani for two"];

const transport = new DefaultChatTransport({ api: "/api/chat" });

export function Chat({ diet, allergens }: { diet: Diet; allergens: string[] }) {
  const [text, setText] = useState("");
  const [answers, setAnswers] = useState(0); // goes up after each answer, which makes the cart reload
  const { messages, sendMessage, status, error } = useChat({ transport, onFinish: () => setAnswers((n) => n + 1) });
  const busy = status === "submitted" || status === "streaming";
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [messages, status]);

  function ask(question: string) {
    if (!question.trim() || busy) return;
    setText("");
    void sendMessage({ text: question });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    ask(text);
  }

  const avoid = [diet === "nonveg" ? "" : `${DIET_NAMES[diet]} only`, ...allergens.map((one) => `no ${allergenName(one)}`)].filter(Boolean);

  return (
    <main className="workspace">
      <section className="chat" aria-label="Chat with Genie">
        <div className="messages" aria-live="polite">
          <div className="thread">
            {messages.length === 0 && (
              <div className="welcome">
                <Plate />
                <h1>What would you like to <b><em>eat</em> today?</b></h1>
                {avoid.length > 0 && <p className="checked"><Icon name="check" /><span>Checked on every dish: {avoid.join(", ")}.</span></p>}
                <div className="ideas">
                  {IDEAS.map((idea) => (
                    <button key={idea} type="button" className="idea" onClick={() => ask(idea)}>{idea}</button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((message, i) => (
              <Message key={message.id} message={message} canAnswer={!busy && i === messages.length - 1} onYes={() => ask("yes")} />
            ))}
            {busy && <p className="working">Genie is working on it</p>}
            {error && <p role="alert" className="error">{errorText(error)}</p>}
            <div ref={end} />
          </div>
        </div>
        <div className="ask">
          <form onSubmit={submit}>
            <input
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="What do you feel like?"
              aria-label="Message Genie"
              maxLength={1000}
              autoFocus
            />
            <button className="round" aria-label="Send" disabled={busy || !text.trim()}><Icon name="arrow" /></button>
          </form>
        </div>
      </section>
      <CartPanel reload={answers} />
    </main>
  );
}

function Message({ message, canAnswer, onYes }: { message: UIMessage; canAnswer: boolean; onYes: () => void }) {
  const texts = message.parts.filter((part) => part.type === "text");
  if (message.role === "user") return <div className="message user">{texts.map((part, i) => <p key={i}>{part.text}</p>)}</div>;

  const tools = message.parts.filter(isToolUIPart);
  const steps = tools.filter((part) => !isCard(part));
  const card = tools.findLast(isCard);
  const restaurant = card && cardRestaurant(card);
  return (
    <div className="message">
      {steps.length > 0 && <ul className="steps" aria-label="What Genie did">{steps.map((part) => <ToolStep key={part.toolCallId} part={part} />)}</ul>}
      {texts.map((part, i) => <Reply key={i} text={restaurant ? besideCard(part.text, restaurant) : part.text} />)}
      {tools.filter(isCard).map((part) => (
        <ToolCard key={part.toolCallId} part={part} onYes={canAnswer && part === tools.at(-1) ? onYes : undefined} />
      ))}
    </div>
  );
}

/** Our API answers a refused request with JSON. Anything else is a plain sentence already. */
function errorText(error: Error) {
  try {
    return JSON.parse(error.message).error.message as string;
  } catch {
    return error.message || "Something went wrong. Please try again.";
  }
}
