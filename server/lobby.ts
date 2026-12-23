import {
  maximum,
  chatLimit,
  chatCooldown,
  type Assignment,
  type Results,
  type RoundView,
  type PlayerView,
  minimum,
  packs,
  times,
  type Lobby,
  type Player,
} from "../src/data/packs.js";
import { locations } from "./locations.js";
import { animals } from "./animals.js";

const mockNames = [
  "Maya",
  "Jasper",
  "Nina",
  "Felix",
  "Stella",
  "Theo",
  "Ivy",
  "Miles",
];

function draw<T>(pool: T[]) {
  return pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
}

interface Round {
  id: string;
  phase: RoundView["phase"];
  roster: Player[];
  endsAt: number;
  spy: string;
  location: string;
  votes: Map<string, string>;
  results: Results | null;
}
type SavedRoom = {
  state: Lobby;
  assignments: Map<string, Assignment>;
  round: Round | null;
  scores: Record<string, number>;
};
export class Room {
  state: Lobby = {
    players: [],
    messages: [],
    minutes: 8,
    pack: packs[0].id,
  };
  private assignments = new Map<string, Assignment>();
  private round: Round | null = null;
  private scores: Record<string, number> = {};
  constructor(saved?: SavedRoom) {
    if (saved) {
      this.state = { ...saved.state, messages: saved.state.messages ?? [] };
      this.scores = saved.scores ?? {};
      this.round = saved.round ?? null;
      if (this.round) this.assignments = saved.assignments;
    }
  }
  snapshot(): SavedRoom {
    return {
      state: this.state,
      assignments: this.assignments,
      round: this.round,
      scores: this.scores,
    };
  }
  private get deck() {
    return this.state.pack === "animals" ? animals : locations;
  }
  get deadline() {
    return this.round?.phase === "playing" ? this.round.endsAt : null;
  }
  expire(now: number) {
    if (this.round?.phase !== "playing" || now < this.round.endsAt)
      return false;
    this.round.phase = "voting";
    this.resolveVotes();
    return true;
  }
  view(id: string): PlayerView {
    const r = this.round;
    const assignment = this.assignments.get(id) ?? null;
    const voters = this.state.players;
    return {
      ...this.state,
      scores: this.scores,
      assignment,
      round: r
        ? {
            id: r.id,
            phase: r.phase,
            roster: r.roster,
            endsAt: r.endsAt,
            locations: this.deck.map((l) => l.location),
            vote: r.votes.get(id) ?? null,
            locked: voters.filter((p) => r.votes.has(p.id)).length,
            voters: voters.length,
            results: r.results,
          }
        : null,
    };
  }
  private resolveVotes() {
    const r = this.round;
    if (
      !r ||
      r.phase !== "voting" ||
      this.state.players.some((p) => !r.votes.has(p.id))
    )
      return;
    const counts: Record<string, number> = {};
    for (const target of r.votes.values())
      counts[target] = (counts[target] ?? 0) + 1;
    const highest = Math.max(...Object.values(counts));
    const leaders = Object.keys(counts).filter((id) => counts[id] === highest);
    const outcome =
      leaders.length !== 1
        ? "tie"
        : leaders[0] === r.spy
          ? "caught"
          : "escaped";
    if (
      outcome === "caught" &&
      this.state.players.some((p) => p.id === r.spy)
    ) {
      r.phase = "guessing";
      return;
    }
    this.finish(r, outcome, null);
  }
  private finish(r: Round, outcome: Results["outcome"], guess: string | null) {
    const points: Record<string, number> = {},
      counts: Record<string, number> = {};
    for (const [voter, target] of r.votes) {
      counts[target] = (counts[target] ?? 0) + 1;
      if (outcome === "caught" && target === r.spy) points[voter] = 1;
    }
    points[r.spy] = outcome === "caught" ? Number(guess === r.location) : 2;
    for (const [id, delta] of Object.entries(points))
      this.scores[id] = (this.scores[id] ?? 0) + delta;
    r.results = {
      spy: r.spy,
      location: r.location,
      guess,
      outcome,
      points,
      counts,
    };
    r.phase = "results";
  }
  admissionError(id: string) {
    if (this.state.players.some((p) => p.id === id)) return;
    if (this.assignments.size && !this.assignments.has(id))
      return "Game in progress. Try again after the host ends the game.";
    if (this.state.players.length >= maximum)
      return "Lobby full. All eight seats are taken.";
  }
  private connections = new Map<string, number>();
  join(player: Player) {
    const count = this.connections.get(player.id) ?? 0;
    if (this.admissionError(player.id)) return false;
    if (!this.state.players.some((p) => p.id === player.id)) {
      if (!player.username) {
        const roster = this.round?.roster ?? this.state.players;
        const returning = roster.find((p) => p.id === player.id);
        const name =
          returning?.displayName ??
          draw(
            mockNames.filter((n) => !roster.some((p) => p.displayName === n)),
          );
        player = { ...player, username: name, displayName: name };
      }
      this.state.players.push(player);
    }
    this.connections.set(player.id, count + 1);
    return true;
  }
  leave(id: string) {
    const count = this.connections.get(id) ?? 0;
    if (count > 1) {
      this.connections.set(id, count - 1);
      return;
    }
    this.connections.delete(id);
    this.state.players = this.state.players.filter((p) => p.id !== id);
    // Keep the original deal for returning players until the host ends it.
    if (!this.state.players.length) {
      this.assignments.clear();
      this.round = null;
      this.scores = {};
      this.state.messages = [];
    } else if (this.round?.phase === "guessing" && id === this.round.spy) {
      this.finish(this.round, "caught", null);
    } else {
      this.resolveVotes();
    }
  }
  change(id: string, key: unknown, value: unknown) {
    const s = this.state;
    const r = this.round;
    if (r) {
      if (!s.players.some((p) => p.id === id)) return false;
      if (
        key === "vote" &&
        r.phase === "voting" &&
        typeof value === "string" &&
        value !== id &&
        !r.votes.has(id) &&
        r.roster.some((p) => p.id === value)
      ) {
        r.votes.set(id, value);
        this.resolveVotes();
        return true;
      }
      if (
        key === "guess" &&
        r.phase === "guessing" &&
        id === r.spy &&
        typeof value === "string" &&
        this.deck.some((l) => l.location === value)
      ) {
        this.finish(r, "caught", value);
        return true;
      }
      if (s.players[0]?.id !== id) return false;
      if (key === "end" && r.phase === "playing") {
        r.phase = "voting";
        this.resolveVotes();
        return true;
      }
      if (key === "lobby" && r.phase === "results") {
        this.assignments.clear();
        this.round = null;
        return true;
      }
      return false;
    }
    if (key === "chat") {
      const player = s.players.find((p) => p.id === id);
      if (
        !player ||
        this.assignments.size ||
        typeof value !== "string" ||
        value.length > chatLimit
      )
        return false;
      const text = value.trim();
      const time = Date.now();
      if (
        !text ||
        s.messages.some((m) => m.sender === id && time - m.time < chatCooldown)
      )
        return false;
      s.messages.push({
        id: crypto.randomUUID(),
        sender: id,
        name: player.displayName,
        text,
        time,
      });
      if (s.messages.length > 40) s.messages.shift();
      return true;
    }
    if (s.players[0]?.id !== id) return false;
    if (key === "minutes" && typeof value === "number" && times.includes(value))
      s.minutes = value;
    else if (
      key === "pack" &&
      typeof value === "string" &&
      packs.some((p) => p.id === value)
    )
      s.pack = value;
    else if (
      key === "start" &&
      s.players.length >= minimum &&
      s.players.length <= maximum
    ) {
      s.messages = [];
      const { location, roles } = draw([...this.deck]);
      const available = [...roles];
      const spy = draw([...s.players]);
      this.round = {
        id: crypto.randomUUID(),
        phase: "playing",
        roster: [...s.players],
        spy: spy.id,
        location,
        endsAt: Date.now() + s.minutes * 60000,
        votes: new Map(),
        results: null,
      };
      for (const player of s.players) {
        this.assignments.set(
          player.id,
          player === spy
            ? { isSpy: true, location: null, role: null }
            : { isSpy: false, location, role: draw(available) },
        );
      }
    } else return false;
    return true;
  }
}
