"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, isToolUIPart, type UIMessage } from "ai";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { CartPanel } from "./cart-panel";
import { ToolStep } from "./tool-step";

const IDEAS = ["Something spicy under Rs 300", "A light lunch in 30 minutes", "Biryani for two"];

const transport = new DefaultChatTransport({ api: "/api/chat" });

export function Chat() {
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

  return (
    <div className="chat-layout">
      <section className="chat" aria-label="Chat with Genie">
        <div className="messages" aria-live="polite">
          {messages.length === 0 && (
            <div className="ideas">
              <p>Tell me what you feel like eating. I check your diet and allergies on every dish.</p>
              {IDEAS.map((idea) => (
                <button key={idea} type="button" className="idea" onClick={() => ask(idea)}>{idea}</button>
              ))}
            </div>
          )}
          {messages.map((message, i) => (
            <Message key={message.id} message={message} canAnswer={!busy && i === messages.length - 1} onYes={() => ask("yes")} />
          ))}
          {busy && <p className="muted">Genie is working on it...</p>}
          {error && <p role="alert" className="error">{errorText(error)}</p>}
          <div ref={end} />
        </div>
        <form onSubmit={submit} className="ask">
          <input
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Message Genie"
            aria-label="Message Genie"
            maxLength={1000}
            autoFocus
          />
          <button disabled={busy || !text.trim()}>Send</button>
        </form>
      </section>
      <CartPanel reload={answers} />
    </div>
  );
}

function Message({ message, canAnswer, onYes }: { message: UIMessage; canAnswer: boolean; onYes: () => void }) {
  const lastTool = message.parts.findLast(isToolUIPart);
  return (
    <div className={`message ${message.role}`}>
      {message.parts.map((part, i) => {
        if (part.type === "text") return <p key={i}>{part.text}</p>;
        if (isToolUIPart(part)) return <ToolStep key={i} part={part} onYes={canAnswer && part === lastTool ? onYes : undefined} />;
        return null;
      })}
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
