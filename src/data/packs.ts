export const packs = [
  {
    id: "locations",
    title: "Locations",
    subtitle: "Classic spots & roles",
    hidden: "Spy",
    subject: "location",
  },
  {
    id: "animals",
    title: "Animals",
    subtitle: "Find the Chameleon",
    hidden: "Chameleon",
    subject: "animal",
  },
];
export function getPack(id?: string) {
  return packs.find((p) => p.id === id) ?? packs[0];
}
export const times = [5, 6, 8, 10];
export const minimum = 3;
export const maximum = 8;
export type Assignment =
  | { isSpy: true; location: null; role: null }
  | { isSpy: false; location: string; role: string };
export interface Player {
  id: string;
  username: string;
  displayName: string;
  avatar: string | null;
}
export const chatLimit = 240;
export const chatCooldown = 750;
export interface ChatMessage {
  id: string;
  sender: string;
  name: string;
  text: string;
  time: number;
}
export interface Lobby {
  messages: ChatMessage[];
  players: Player[];
  minutes: number;
  pack: string;
}

export interface Results {
  spy: string;
  location: string;
  guess: string | null;
  outcome: "caught" | "tie" | "escaped";
  points: Record<string, number>;
  counts: Record<string, number>;
}
export interface RoundView {
  id: string;
  phase: "playing" | "voting" | "guessing" | "results";
  roster: Player[];
  endsAt: number;
  locations: string[];
  vote: string | null;
  locked: number;
  voters: number;
  results: Results | null;
}
export type PlayerView = Lobby & {
  scores: Record<string, number>;
  assignment: Assignment | null;
  round: RoundView | null;
};
