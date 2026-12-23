import { Avatar } from "./Avatar";

import { useEffect, useState } from "react";
import {
  Plus,
  ChevronUp,
  ChevronDown,
  PenLine,
  Timer,
  NotebookPen,
  MapPin,
  PawPrint,
  Check,
  X,
  LockKeyhole,
  Trophy,
} from "lucide-react";
import { getPack, type PlayerView, type Player } from "./data/packs";
function NoteRow({
  player,
  text,
  update,
}: {
  player: Player;
  text: string;
  update: (text: string) => void;
}) {
  const [open, toggle] = useState(false);
  return (
    <div className="note-row">
      <div className="flex items-center gap-3">
        <Avatar player={player} />
        <b className="truncate" title={player.username}>
          {player.displayName}
        </b>
        <button
          className="badge ml-auto shrink-0"
          aria-expanded={open}
          onClick={() => toggle(!open)}
        >
          {open ? (
            <>
              <ChevronUp size={15} />
              Hide
            </>
          ) : text.trim() ? (
            <>
              <PenLine size={14} />
              View note
            </>
          ) : (
            <>
              <Plus size={15} />
              Add note
            </>
          )}
        </button>
      </div>
      {open && (
        <textarea
          autoFocus
          aria-label={"Notes on " + player.displayName}
          placeholder="Add a note..."
          maxLength={2000}
          rows={2}
          value={text}
          onChange={(e) => update(e.target.value)}
        />
      )}
    </div>
  );
}
function Clock({ deadline, minutes }: { deadline: number; minutes: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [deadline]);
  const ms = Math.max(0, Math.min(minutes * 60000, deadline - now));
  const seconds = Math.ceil(ms / 1000);
  return (
    <div className={"clock" + (seconds <= 30 ? " urgent" : "")}>
      <Timer size={20} />
      <b role="timer">
        {String(Math.floor(seconds / 60)).padStart(2, "0")}:
        {String(seconds % 60).padStart(2, "0")}
      </b>
      <progress
        aria-label="Questioning time remaining"
        value={ms}
        max={minutes * 60000}
      />
    </div>
  );
}

const storageKey = "espionage:private";
type Scratch = {
  key: string;
  notes: Record<string, string>;
  excluded: string[];
};
function loadScratch(key: string): Scratch {
  try {
    const value = JSON.parse(sessionStorage.getItem(storageKey) ?? "null");
    if (value?.key === key) return value;
  } catch {}
  return { key, notes: {}, excluded: [] };
}
export function Round({
  room,
  id,
  online,
  send,
  deadline,
}: {
  room: PlayerView;
  id: string;
  online: boolean;
  send: (key: string, value?: unknown) => void;
  deadline: number;
}) {
  const round = room.round!;
  const pack = getPack(room.pack);
  const Icon = pack.id === "animals" ? PawPrint : MapPin;
  const hidden = pack.id === "animals" ? pack.hidden : "spy";
  function artwork(name: string) {
    return (
      "/" + pack.id + "/" + name.toLowerCase().replaceAll(" ", "-") + ".jpg"
    );
  }
  const card = room.assignment!;
  const host = room.players[0]?.id === id;
  const [scratch, save] = useState(() => loadScratch(round.id + ":" + id));
  const [choice, choose] = useState("");
  const [guess, select] = useState("");
  const [expanded, setExpanded] = useState<typeof round.phase | null>(null);
  const playing = round.phase === "playing";
  const showMap = (playing && card.isSpy) || expanded === round.phase;
  const toggleMap = (
    <button
      className="location-toggle"
      aria-expanded={showMap}
      onClick={() => setExpanded(showMap ? null : round.phase)}
    >
      <Icon size={17} /> {pack.title}{" "}
      {showMap ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
    </button>
  );
  const others = round.roster.filter((p) => p.id !== id);
  const result = round.results;
  useEffect(() => {
    try {
      if (result) sessionStorage.removeItem(storageKey);
      else sessionStorage.setItem(storageKey, JSON.stringify(scratch));
    } catch {}
  }, [scratch, result]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [round.phase, showMap]);
  const locations = (guessing: boolean) => (
    <div className={guessing ? "places guessing" : "places"}>
      {round.locations.map((name) => {
        const excluded = scratch.excluded.includes(name);
        return (
          <button
            key={name}
            aria-pressed={guessing ? guess === name : excluded}
            className={excluded ? "excluded" : ""}
            onClick={() =>
              guessing
                ? select(name)
                : save({
                    ...scratch,
                    excluded: excluded
                      ? scratch.excluded.filter((v) => v !== name)
                      : [...scratch.excluded, name],
                  })
            }
          >
            <img src={artwork(name)} loading="lazy" alt="" />
            <span>{name}</span>
            {guessing && guess === name ? (
              <Check size={15} />
            ) : excluded ? (
              <X size={15} />
            ) : null}
          </button>
        );
      })}
    </div>
  );
  if (result) {
    const spy = round.roster.find((p) => p.id === result.spy)!;
    return (
      <section className="decision">
        <h1>
          {pack.hidden} {result.outcome === "caught" ? "caught" : "escaped"}
        </h1>
        <p>
          {spy.displayName} was the {hidden}. The {pack.subject} was{" "}
          <b className="gold">{result.location}</b>.{" "}
          {result.outcome === "tie"
            ? "The vote was tied."
            : result.outcome === "escaped"
              ? "Someone else got the most votes."
              : result.guess
                ? "The " +
                  hidden +
                  " guessed " +
                  result.guess +
                  (result.guess === result.location ? " correctly." : ".")
                : "The " + hidden + " left before guessing."}
        </p>
        <h2>
          <Trophy /> Scoreboard
        </h2>
        <div className="scores">
          <b>Player</b>
          <b>Votes</b>
          <b>Round</b>
          <b>Total</b>
          {[...round.roster]
            .sort((a, b) => (room.scores[b.id] ?? 0) - (room.scores[a.id] ?? 0))
            .map((p) => (
              <div className="contents" key={p.id}>
                <span className="player-label" title={p.username}>
                  <Avatar player={p} />
                  <span className="truncate">{p.displayName}</span>
                  {p.id === spy.id && <em className="gold">{pack.hidden}</em>}
                </span>
                <span>{result.counts[p.id] ?? 0}</span>
                <span className="gold">+{result.points[p.id] ?? 0}</span>
                <b>{room.scores[p.id] ?? 0}</b>
              </div>
            ))}
        </div>
        {host ? (
          <button
            className="action"
            disabled={!online}
            onClick={() => send("lobby")}
          >
            Back to Lobby
          </button>
        ) : (
          <p>Waiting for the host to return everyone to the lobby.</p>
        )}
      </section>
    );
  }
  if (round.phase === "guessing" && showMap)
    return (
      <section className="map-panel reference">
        <div className="map-heading">
          {toggleMap}
          <button className="badge" onClick={() => setExpanded(null)}>
            Back
          </button>
        </div>
        {locations(false)}
      </section>
    );
  if (round.phase === "guessing")
    return (
      <section className={card.isSpy ? "map-panel final-guess" : "decision"}>
        <div className="map-heading">
          <h1>{pack.hidden} caught</h1>
          {!card.isSpy && toggleMap}
          {card.isSpy && (
            <button
              className="action"
              disabled={!online || !guess}
              onClick={() => send("guess", guess)}
            >
              Lock guess
            </button>
          )}
        </div>
        {card.isSpy ? (
          <>
            <p>
              {guess
                ? "Selected: " + guess
                : "Guess the " + pack.subject + " for one bonus point."}
            </p>
            {locations(true)}
          </>
        ) : (
          <p>
            The {hidden} gets one chance to guess the {pack.subject}.
          </p>
        )}
      </section>
    );
  return (
    <>
      {round.phase === "playing" ? (
        <div className="round-bar">
          <Clock deadline={deadline} minutes={room.minutes} />
          {host && (
            <button
              className="action"
              disabled={!online}
              onClick={() => send("end")}
            >
              End Round
            </button>
          )}
        </div>
      ) : (
        <section className="decision">
          <div className="map-heading">
            <h1>Who is the {hidden}?</h1>
          </div>
          <p>
            {round.locked} of {round.voters} votes locked.{" "}
            {round.vote
              ? "Waiting for the remaining votes."
              : "Choose one player. You cannot change a locked vote."}
          </p>
          <div className="ballot">
            {others.map((p) => (
              <button
                key={p.id}
                title={p.username}
                disabled={!!round.vote}
                aria-pressed={(round.vote ?? choice) === p.id}
                onClick={() => choose(p.id)}
              >
                <span className="player-label">
                  <Avatar player={p} />
                  <span className="truncate">{p.displayName}</span>
                </span>
                {(round.vote ?? choice) === p.id && <Check size={18} />}
              </button>
            ))}
          </div>
          {!round.vote && (
            <button
              className="action"
              disabled={!online || !choice}
              onClick={() => send("vote", choice)}
            >
              Lock vote
            </button>
          )}
        </section>
      )}
      <div className={showMap ? "round-layout map-open" : "round-layout"}>
        <section className="assignment">
          <img src={artwork(card.location ?? pack.hidden)} alt="" />
          <div className="briefing">
            <span className="badge">
              <LockKeyhole size={13} />
              Your assignment
            </span>
            <h2>{card.location ?? "You are the " + hidden}</h2>
            {card.isSpy ? (
              <p>Blend in and listen for clues to the secret {pack.subject}.</p>
            ) : (
              <>
                <p>Your role</p>
                <b>{card.role}</b>
              </>
            )}
          </div>
        </section>

        {playing && (
          <section
            className={showMap ? "location-panel map-panel" : "location-panel"}
          >
            <div className="map-heading">
              {card.isSpy ? (
                <b className="flex items-center gap-2">
                  <Icon className="gold" size={17} />
                  {pack.title}
                </b>
              ) : (
                toggleMap
              )}
              {showMap && (
                <span className="count">
                  {round.locations.length - scratch.excluded.length} left
                </span>
              )}
            </div>
            {showMap && locations(false)}
          </section>
        )}
        {!card.isSpy && (
          <section className="tools notes-panel">
            <b className="flex items-center gap-2">
              <NotebookPen className="gold" size={17} />
              Private notes
            </b>
            <div className="notes">
              {others.map((p) => (
                <NoteRow
                  key={p.id}
                  player={p}
                  text={scratch.notes[p.id] ?? ""}
                  update={(text) =>
                    save({
                      ...scratch,
                      notes: { ...scratch.notes, [p.id]: text },
                    })
                  }
                />
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  );
}
