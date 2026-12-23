import { Avatar } from "./Avatar";
import { Round } from "./Round";
import { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";

import {
  Crown,
  BookOpen,
  X,
  Timer,
  Layers,
  Check,
  ArrowRight,
  UserRound,
  Users,
  ScanEye,
  SlidersHorizontal,
  LockKeyhole,
} from "lucide-react";
import {
  packs,
  getPack,
  times,
  minimum,
  maximum,
  type PlayerView,
  type Player,
} from "./data/packs";
import { WaitingRoom } from "./WaitingRoom";
import { mock, session } from "./session";
import "@fontsource/barlow-condensed/latin-700.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-700.css";
import "./style.css";

function App() {
  const [policy, setPolicy] = useState<"privacy" | "terms" | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const socket = useRef<WebSocket | null>(null);
  const [names, setNames] = useState(new Map<string, string>());
  const [raw, update] = useState<PlayerView & { deadline: number }>();
  const [id, identify] = useState("");
  const [online, connect] = useState(false);
  const [error, fail] = useState("");
  useEffect(() => {
    let disposed = false,
      retry = 0,
      attempts = 0;
    session(setNames)
      .then((auth) => {
        async function join() {
          if (disposed) return;
          try {
            const res = await fetch("/api/join", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(auth),
              signal: AbortSignal.timeout(15000),
            });
            if (disposed) return;
            if (res.status === 401)
              return fail("Discord sign-in expired. Reload to rejoin.");
            if (res.status === 409)
              return fail((await res.json<{ error: string }>()).error);
            if (!res.ok) throw Error();
            const { room, ticket } = await res.json<{
              room: string;
              ticket: string;
            }>();
            if (disposed) return;
            const url = new URL("/api/live", location.href);
            url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
            url.search = new URLSearchParams({ room, ticket }).toString();
            const ws = (socket.current = new WebSocket(url));
            const timeout = window.setTimeout(() => ws.close(), 15000);
            ws.onmessage = (event) => {
              const state = JSON.parse(event.data);
              if (state.identity) return identify(state.identity);
              clearTimeout(timeout);
              attempts = 0;
              update({
                ...state,
                deadline: state.round
                  ? Date.now() + state.round.endsAt - state.serverTime
                  : 0,
              });
              connect(true);
              fail("");
            };
            ws.onclose = () => {
              clearTimeout(timeout);
              reconnect();
            };
          } catch {
            reconnect();
          }
        }
        function reconnect() {
          if (disposed) return;
          connect(false);
          if (++attempts >= 5)
            return fail(
              "Lobby unavailable. Check the Activity URL mapping and retry.",
            );
          retry = window.setTimeout(
            join,
            Math.min(5000, 500 * 2 ** (attempts - 1)),
          );
        }
        join();
      })
      .catch((e) => fail(e.message || "Discord authorization failed"));
    return () => {
      disposed = true;
      clearTimeout(retry);
      socket.current?.close();
    };
  }, []);
  const profile = (p: Player) =>
    names.has(p.id) ? { ...p, displayName: names.get(p.id)! } : p;
  const room =
    raw && names.size
      ? {
          ...raw,
          players: raw.players.map(profile),
          round: raw.round && {
            ...raw.round,
            roster: raw.round.roster.map(profile),
          },
        }
      : raw;
  const players = room?.players ?? [];
  const pack = getPack(room?.pack);
  const host = players[0]?.id === id;
  const missing = minimum - players.length;
  const change = (key: string, value?: unknown) => {
    if (
      online &&
      (host || ["chat", "vote", "guess"].includes(key)) &&
      socket.current?.readyState === WebSocket.OPEN
    )
      socket.current.send(JSON.stringify({ key, value }));
  };
  return (
    <main className={room && !room.round && !error ? "lobby" : undefined}>
      <header className="flex items-center gap-3">
        <ScanEye size={32} className="gold" />
        <strong>ESPIONAGE</strong>
        <span className="status ml-auto">
          <i className={online ? "live" : ""} />
          {online
            ? mock
              ? "Mock Mode"
              : "Connected"
            : room
              ? "Reconnecting"
              : "Connecting"}
        </span>
        <button
          aria-label="Lobby guide"
          onClick={() => dialog.current?.showModal()}
          className="icon"
        >
          <BookOpen size={18} />
        </button>
      </header>
      <dialog
        ref={dialog}
        onClose={() => setPolicy(null)}
        className={policy ? "policy" : undefined}
      >
        <button
          className="icon float-right"
          aria-label="Close"
          onClick={() => dialog.current?.close()}
        >
          <X size={18} />
        </button>
        {policy ? (
          <>
            <button className="policy-link" onClick={() => setPolicy(null)}>
              Back to guide
            </button>
            <iframe title="Espionage policies" src={"/" + policy + "/"} />
          </>
        ) : (
          <>
            <h2>Lobby guide</h2>
            <p>
              The first player to join hosts the lobby. If they leave, the next
              player takes over.
            </p>
            <p>
              Play with 3–8 people. One player is the {pack.hidden}. Everyone
              else knows the secret {pack.subject} and gets a different role.
              Keep your card private. Take turns asking questions and answering
              in character. Vote when time runs out or the host ends
              questioning. A tie or a wrong pick earns the {pack.hidden} two
              points. If caught, the {pack.hidden} can earn one point by
              guessing the {pack.subject}. Each correct voter earns one point.
            </p>
            {mock && (
              <p>Open this URL in separate new tabs to add test players.</p>
            )}
            <nav className="flex flex-wrap gap-4 mt-5">
              <button
                className="policy-link"
                onClick={() => setPolicy("privacy")}
              >
                Privacy Policy
              </button>
              <button
                className="policy-link"
                onClick={() => setPolicy("terms")}
              >
                Terms of Service
              </button>
            </nav>
          </>
        )}
      </dialog>
      {error || !room ? (
        <section className="center">
          <h2>{error || "Joining lobby…"}</h2>
          {error && (
            <button className="action" onClick={() => location.reload()}>
              Retry
            </button>
          )}
        </section>
      ) : room.round && room.assignment ? (
        <Round
          key={room.round.id}
          room={room}
          id={id}
          online={online}
          deadline={room.deadline}
          send={change}
        />
      ) : (
        <>
          <div className="intro flex items-end justify-between">
            <h1>Mission lobby</h1>
            <small>CLASSIFIED &nbsp; // &nbsp; 01</small>
          </div>
          <WaitingRoom
            room={room}
            id={id}
            online={online}
            send={(text) => change("chat", text)}
          >
            <div className="panels">
              <section className="roster">
                <h2>
                  <Users />
                  Players{" "}
                  <span className="count">
                    {players.length} / {maximum}
                  </span>
                </h2>
                <div className="list">
                  {players.map((player, index) => (
                    <div className="row" key={player.id}>
                      <Avatar player={player} />
                      <span title={player.username} className="truncate">
                        {player.displayName}
                      </span>
                      {player.id === id && <em>You</em>}
                      <em className="shrink-0">
                        {room.scores?.[player.id] ?? 0} pts
                      </em>
                      {!index && (
                        <span className="badge ml-auto">
                          <Crown size={14} />
                          Host
                        </span>
                      )}
                    </div>
                  ))}
                  {Array.from({ length: Math.max(0, missing) }, (_, i) => (
                    <div className="row empty" key={i}>
                      <UserRound size={19} />
                      Waiting for player…
                    </div>
                  ))}
                </div>
              </section>
              <section className="config">
                <h2>
                  <SlidersHorizontal />
                  Match settings
                  {!host && (
                    <LockKeyhole className="ml-auto" aria-label="Host only" />
                  )}
                </h2>
                <fieldset disabled={!host || !online}>
                  <legend>
                    <Timer />
                    Questioning time
                  </legend>
                  <div className="times">
                    {times.map((t) => (
                      <button
                        key={t}
                        aria-pressed={room.minutes === t}
                        onClick={() => change("minutes", t)}
                      >
                        {t} min
                      </button>
                    ))}
                  </div>
                </fieldset>
                <fieldset disabled={!host || !online}>
                  <legend>
                    <Layers />
                    Pack theme
                  </legend>
                  {packs.map((p) => (
                    <button
                      className="pack"
                      data-pack={p.id}
                      key={p.id}
                      aria-pressed={room.pack === p.id}
                      onClick={() => change("pack", p.id)}
                    >
                      <span>
                        {p.title}
                        <em>{p.subtitle}</em>
                      </span>
                      {room.pack === p.id && <Check size={21} />}
                    </button>
                  ))}
                </fieldset>
              </section>
            </div>
            <footer>
              <div>
                <b>
                  {!online
                    ? "Reconnecting…"
                    : missing > 0
                      ? "Waiting for players"
                      : host
                        ? "Ready to start"
                        : "Waiting for host"}
                </b>
                <p>
                  {missing > 0
                    ? "Need " +
                      missing +
                      " more player" +
                      (missing === 1 ? "" : "s") +
                      " to start."
                    : host
                      ? "Everyone will receive a private assignment."
                      : "Only the host can start the game."}
                </p>
              </div>
              {host && (
                <button
                  className="action"
                  disabled={missing > 0 || !online}
                  onClick={() => change("start")}
                >
                  Start Game <ArrowRight size={20} />
                </button>
              )}
            </footer>
          </WaitingRoom>
        </>
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
