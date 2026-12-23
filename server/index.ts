import { DurableObject } from "cloudflare:workers";
import type { Player } from "../src/data/packs";
import { identify } from "./identity";
import { Room } from "./lobby";
interface Env {
  ROOMS: DurableObjectNamespace<GameRoom>;
  DISCORD_CLIENT_ID: string;
  DISCORD_CLIENT_SECRET?: string;
  LOCAL_TEST?: string;
}
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url),
      path = url.pathname;
    const local =
      env.LOCAL_TEST === "yes" &&
      ["127.0.0.1", "localhost"].includes(url.hostname);
    const ready =
      /^\d{15,22}$/.test(env.DISCORD_CLIENT_ID) && !!env.DISCORD_CLIENT_SECRET;
    if (path === "/api/config")
      return json({ client_id: env.DISCORD_CLIENT_ID, ready, local });
    if (path.startsWith("/api/avatar/")) {
      const img = path.slice(12);
      if (!/^(avatars\/\d+\/[a-f0-9_]+|embed\/avatars\/[0-5])\.png$/.test(img))
        return json(null, 400);
      return fetch("https://cdn.discordapp.com/" + img + "?size=128");
    }
    if (
      path === "/api/live" &&
      req.headers.get("Upgrade")?.toLowerCase() === "websocket"
    ) {
      const room = url.searchParams.get("room") || "";
      if (
        !/^(discord:[\w:-]{1,180}|mock:local)$/.test(room) ||
        (!local && room === "mock:local")
      )
        return json(null, 403);
      return env.ROOMS.getByName(room).fetch(req);
    }
    if (
      req.method !== "POST" ||
      !req.headers.get("content-type")?.startsWith("application/json") ||
      Number(req.headers.get("content-length")) > 8192
    )
      return json(null, 400);
    const body = await req.json<Record<string, unknown>>().catch(() => null);
    if (!body) return json(null, 400);
    if (path === "/api/token") {
      if (!ready) return json(null, 503);
      if (typeof body.code !== "string" || !body.code) return json(null, 400);
      try {
        const res = await fetch("https://discord.com/api/oauth2/token", {
          method: "POST",
          body: new URLSearchParams({
            client_id: env.DISCORD_CLIENT_ID,
            client_secret: env.DISCORD_CLIENT_SECRET!,
            grant_type: "authorization_code",
            code: body.code,
          }),
          signal: AbortSignal.timeout(10000),
        });
        if (!res.ok) return json(null, 401);
        const { access_token } = await res.json<{ access_token: string }>();
        return json({ access_token });
      } catch {
        return json(null, 502);
      }
    }
    if (path === "/api/join") {
      const auth = await identify(body, env.DISCORD_CLIENT_ID, local).catch(
        () => null,
      );
      if (!auth) return json(null, 401);
      const result = await env.ROOMS.getByName(auth.room).issue(auth.player);
      return "error" in result
        ? json(result, 409)
        : json({ room: auth.room, ...result });
    }
    return json(null, 404);
  },
} satisfies ExportedHandler<Env>;

type Snapshot = ReturnType<Room["snapshot"]> & {
  departures: Record<string, number>;
};
export class GameRoom extends DurableObject<Env> {
  private room = new Room();
  private departures: Record<string, number> = {};
  private kv = this.ctx.storage.kv;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const saved = this.kv.get<Snapshot>("lobby");
    if (saved) {
      this.room = new Room(saved);
      this.departures = saved.departures;
      // A deployment can drop connections without a close event.
      for (const { id } of saved.state.players) {
        if (!ctx.getWebSockets(id).length)
          this.departures[id] ??= Date.now() + 5000;
      }
      if (this.room.deadline || Object.keys(this.departures).length)
        ctx.blockConcurrencyWhile(() => this.schedule());
    }
  }
  async issue(player: Player) {
    const error = this.room.admissionError(player.id);
    if (error) return { error };
    const ticket = crypto.randomUUID();
    this.kv.put("ticket:" + ticket, { player, expires: Date.now() + 30000 });
    await this.schedule();
    return { ticket };
  }
  private async schedule() {
    const deadlines = Object.values(this.departures);
    if (this.room.deadline) deadlines.push(this.room.deadline);
    for (const [, t] of this.kv.list<{ expires: number }>({
      prefix: "ticket:",
    }))
      deadlines.push(t.expires);
    if (deadlines.length)
      await this.ctx.storage.setAlarm(Math.min(...deadlines));
  }
  private sync() {
    if (this.room.state.players.length)
      this.kv.put("lobby", {
        ...this.room.snapshot(),
        departures: this.departures,
      });
    else this.kv.delete("lobby");
    for (const ws of this.ctx.getWebSockets())
      if (ws.readyState === 1)
        ws.send(
          JSON.stringify({
            ...this.room.view(this.ctx.getTags(ws)[0]),
            serverTime: Date.now(),
          }),
        );
  }
  async fetch(req: Request) {
    const key = "ticket:" + new URL(req.url).searchParams.get("ticket");
    const t = this.kv.get<{ player: Player; expires: number }>(key);
    if (!t || t.expires <= Date.now()) return json(null, 403);
    this.kv.delete(key);
    const [client, ws] = Object.values(new WebSocketPair());
    const { player } = t;
    // A round may have started or filled since the ticket was issued.
    if (
      !this.room.state.players.some((p) => p.id === player.id) &&
      !this.room.join(player)
    )
      return json(null, 409);
    this.ctx.acceptWebSocket(ws, [player.id]);
    delete this.departures[player.id];
    ws.send(JSON.stringify({ identity: player.id }));
    this.sync();
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage(ws: WebSocket, msg: string | ArrayBuffer) {
    if (typeof msg !== "string" || msg.length > 1024)
      return ws.close(1009, "Invalid message");
    let data;
    try {
      data = JSON.parse(msg);
    } catch {
      return;
    }
    if (this.room.expire(Date.now())) this.sync();
    if (data?.key === "start" && Object.keys(this.departures).length) return;
    if (this.room.change(this.ctx.getTags(ws)[0], data?.key, data?.value)) {
      this.sync();
      if (data.key === "start") await this.schedule();
    }
  }
  async webSocketClose(ws: WebSocket) {
    const id = this.ctx.getTags(ws)[0];
    if (ws.readyState < 2) ws.close(1000);
    if (
      this.ctx
        .getWebSockets(id)
        .some((other) => other !== ws && other.readyState === 1)
    )
      return;
    this.departures[id] = Date.now() + 5000;
    this.sync();
    await this.schedule();
  }
  webSocketError(ws: WebSocket) {
    return this.webSocketClose(ws);
  }
  async alarm() {
    const now = Date.now();
    this.room.expire(now);
    for (const [key, t] of this.kv.list<{ expires: number }>({
      prefix: "ticket:",
    }))
      if (t.expires <= now) this.kv.delete(key);
    for (const [id, deadline] of Object.entries(this.departures)) {
      if (deadline > now) continue;
      delete this.departures[id];
      if (!this.ctx.getWebSockets(id).some((ws) => ws.readyState === 1))
        this.room.leave(id);
    }
    if (!this.room.state.players.length) this.room = new Room();
    this.sync();
    await this.schedule();
  }
}
