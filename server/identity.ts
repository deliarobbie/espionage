import type { Player } from "../src/data/packs.js";
export async function identify(
  auth: Record<string, unknown>,
  DISCORD_CLIENT_ID: string,
  local: boolean,
): Promise<{ player: Player; room: string }> {
  if (
    local &&
    auth.mock === true &&
    /^[a-f0-9-]{36}$/.test(String(auth.id)) &&
    typeof auth.id === "string"
  ) {
    // The room assigns a unique mock name when the socket claims a seat.
    return {
      room: "mock:local",
      player: { id: auth.id, username: "", displayName: "", avatar: null },
    };
  }
  if (
    !DISCORD_CLIENT_ID ||
    typeof auth.token !== "string" ||
    typeof auth.room !== "string" ||
    !/^[\w:-]{1,180}$/.test(auth.room)
  )
    throw Error();
  // Verify both the application and user before accepting Discord identity.
  const r = await fetch("https://discord.com/api/v10/oauth2/@me", {
    headers: { Authorization: "Bearer " + auth.token },
    signal: AbortSignal.timeout(9000),
  });
  if (!r.ok) throw Error();
  const { application, user } = (await r.json()) as {
    application: { id: string };
    user: {
      id: string;
      username: string;
      global_name: string | null;
      avatar: string | null;
      discriminator: string;
    };
  };
  if (application.id !== DISCORD_CLIENT_ID || !user?.id) throw Error();
  const { id, username, global_name, avatar, discriminator } = user;
  const index = Number(discriminator)
    ? Number(discriminator) % 5
    : Number((BigInt(id) >> 22n) % 6n);
  return {
    room: "discord:" + auth.room,
    player: {
      id,
      username,
      displayName: global_name || username,
      avatar:
        "/api/avatar/" +
        (avatar
          ? "avatars/" + id + "/" + avatar + ".png?size=128"
          : "embed/avatars/" + index + ".png"),
    },
  };
}
