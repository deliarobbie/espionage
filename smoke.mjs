import assert from "node:assert/strict";
import { setTimeout as pause } from "node:timers/promises";
const base = "http://127.0.0.1:8787";
async function waitFor(test) {
  for (let i = 0; i < 100; i++) {
    if (test()) return;
    await pause(100);
  }
  throw Error("Timed out waiting for " + test);
}
async function join(id = crypto.randomUUID(), rejection) {
  const resp = await fetch(base + "/api/join", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mock: true, id }),
  });
  if (rejection) {
    assert.equal(resp.status, 409);
    assert.match((await resp.json()).error, rejection);
    return;
  }
  if (!resp.ok) throw Error((await resp.text()).slice(0, 400));
  const ws = new WebSocket(
    "ws://127.0.0.1:8787/api/live?" + new URLSearchParams(await resp.json()),
  );
  ws.id = id;
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.identity) assert.equal(msg.identity, id);
    else ws.lobby = msg;
  };
  ws.change = (key, value) => ws.send(JSON.stringify({ key, value }));
  await waitFor(() => ws.lobby);
  return ws;
}
let a = await join();
const b = await join(),
  c = await join();
await waitFor(() => a.lobby.players.length === 3);
a.change("minutes", 8);
await waitFor(() => b.lobby.minutes === 8);
b.change("minutes", 10);
await pause(300);
assert.equal(a.lobby.minutes, 8);
a.change("minutes", 6);
await waitFor(() => c.lobby.minutes === 6);
a.close();
await pause(250);
a = await join(a.id);
assert.equal(a.lobby.players[0].id, a.id);
assert.equal(a.lobby.players.length, 3);
async function play(group) {
  const [host, guest] = group;
  guest.change("start");
  await pause(200);
  assert.equal(host.lobby.assignment, null);
  host.change("start");
  await waitFor(() => group.every((ws) => ws.lobby.assignment));
  const views = group.map((ws) => ws.lobby);
  const spies = views.filter((v) => v.assignment.isSpy);
  assert.equal(spies.length, 1);
  const others = views.filter((v) => !v.assignment.isSpy);
  const location = others[0].assignment.location;
  assert(location);
  assert(others.every((v) => v.assignment.location === location));
  assert.equal(
    new Set(others.map((v) => v.assignment.role)).size,
    group.length - 1,
  );
  assert.deepEqual(spies[0].assignment, {
    isSpy: true,
    role: null,
    location: null,
  });
  assert.equal(spies[0].round.results, null);
  assert.equal(spies[0].round.locations.length, 30);
  await join(undefined, /progress/);
  guest.change("end");
  await pause(200);
  assert(host.lobby.assignment);
  const card = host.lobby.assignment;
  host.close();
  await pause(200);
  group[0] = await join(host.id);
  assert.deepEqual(group[0].lobby.assignment, card);
  group[0].change("end");
  await waitFor(() => group.every((ws) => ws.lobby.round?.phase === "voting"));
  const spy = group.find((ws) => ws.lobby.assignment.isSpy);
  for (const ws of group)
    ws.change(
      "vote",
      ws === spy ? group.find((other) => other !== spy).id : spy.id,
    );
  await waitFor(() => spy.lobby.round.phase === "guessing");
  assert.equal(spy.lobby.round.results, null);
  spy.change("guess", location);
  await waitFor(() => group.every((ws) => ws.lobby.round.phase === "results"));
  for (const ws of group) assert.equal(ws.lobby.round.results.points[ws.id], 1);
  group[0].change("lobby");
  await waitFor(() => group.every((ws) => ws.lobby.assignment === null));
  assert(group.every((ws) => ws.lobby.minutes === 6));
}
const group = [a, b, c];
await play(group);
while (group.length < 8) group.push(await join());
await join(undefined, /full/);
await play(group);
await play(group);
group[0].close();
await waitFor(() => b.lobby.players[0]?.id === b.id);
b.change("minutes", 5);
await waitFor(() => c.lobby.minutes === 5);
group.slice(1).forEach((ws) => ws.close());
console.log(
  "PASS: 3 and 8 seats, privacy, capacity, permissions, replay, reconnect and host transfer",
);
