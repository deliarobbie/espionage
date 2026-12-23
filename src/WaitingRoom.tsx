import { useEffect, useRef, useState, type ReactNode } from "react";
import { MessagesSquare, Send } from "lucide-react";
import { chatLimit, chatCooldown, type Lobby } from "./data/packs";

export function WaitingRoom({
  room,
  id,
  online,
  send,
  children,
}: {
  room: Lobby;
  id: string;
  online: boolean;
  send: (text: string) => void;
  children: ReactNode;
}) {
  const [draft, setDraft] = useState("");
  const [cooling, setCooling] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const messages = room.messages ?? [];
  const last = messages.at(-1)?.id;
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [last]);
  useEffect(() => {
    if (!cooling) return;
    const timer = window.setTimeout(() => setCooling(false), chatCooldown);
    return () => clearTimeout(timer);
  }, [cooling]);
  const disabled = !online || !draft.trim() || cooling;
  return (
    <div className="lobby-layout">
      <div className="lobby-controls">{children}</div>
      <section className="chat">
        <h2>
          <MessagesSquare />
          Lobby chat
        </h2>
        <div ref={log} role="log" aria-label="Lobby messages">
          {!messages.length && (
            <p className="empty-chat">
              Say hello while you wait. Chat clears when the game starts.
            </p>
          )}
          {messages.map((m) => (
            <div key={m.id} className="message">
              <b className={m.sender === id ? "gold" : ""}>
                {room.players.find((p) => p.id === m.sender)?.displayName ??
                  m.name}
                {m.sender === id && " (you)"}
              </b>
              <time>
                {new Date(m.time).toLocaleTimeString([], {
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </time>
              <div dir="auto">{m.text}</div>
            </div>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (disabled) return;
            send(draft.trim());
            setDraft("");
            setCooling(true);
            input.current?.focus();
          }}
        >
          <input
            ref={input}
            aria-label="Lobby message"
            placeholder={online ? "Message the lobby..." : "Reconnecting..."}
            disabled={!online}
            maxLength={chatLimit}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <button type="submit" aria-label="Send message" disabled={disabled}>
            <Send size={17} />
          </button>
        </form>
      </section>
    </div>
  );
}
