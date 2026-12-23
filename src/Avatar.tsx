import { useState } from "react";
import { UserRound } from "lucide-react";
import type { Player } from "./data/packs";
export function Avatar({ player }: { player: Player }) {
  const [failed, set] = useState(false);
  return player.avatar && !failed ? (
    <img
      className="avatar"
      alt=""
      src={player.avatar}
      onError={() => set(true)}
    />
  ) : (
    <span className="avatar">
      <UserRound size={21} aria-hidden="true" />
    </span>
  );
}
