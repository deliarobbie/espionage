import test from "node:test";
import assert from "node:assert/strict";
import { Room } from "./lobby.js";
import { animals } from "./animals.js";
import { existsSync } from "node:fs";

test("Animals has 30 illustrated cards, seven roles each and a separate Chameleon", () => {
  assert.equal(new Set(animals.map((a) => a.location)).size, 30);
  assert.equal(animals.length, 30);
  for (const { location, roles } of animals) {
    assert.notEqual(location, "Chameleon");
    assert.equal(roles.length, 7);
    assert.equal(new Set(roles).size, 7);
    assert(existsSync("public/animals/" + location.toLowerCase() + ".jpg"));
  }
  assert(existsSync("public/animals/chameleon.jpg"));
});

test("Animals deals private roles, restores the pack and limits guesses to animals", () => {
  const room = new Room();
  const ids = [..."abcdefgh"];
  for (const id of ids)
    room.join({ id, username: id, displayName: id, avatar: null });
  assert(!room.change("b", "pack", "animals"));
  assert(room.change("a", "pack", "animals"));
  assert(room.change("a", "start", null));
  assert(!room.change("a", "pack", "locations"));
  const { spy, location } = room.snapshot().round!;
  const animal = animals.find((a) => a.location === location)!;
  const others = ids.filter((id) => id !== spy);
  assert.deepEqual(room.view(spy).assignment, {
    isSpy: true,
    location: null,
    role: null,
  });
  assert.deepEqual(
    room.view(spy).round!.locations,
    animals.map((a) => a.location),
  );
  const roles = others.map((id) => {
    const card = room.view(id).assignment!;
    assert.equal(card.location, location);
    return card.role;
  });
  assert.deepEqual(new Set(roles), new Set(animal.roles));
  assert(room.change("a", "end", null));
  for (const id of others) assert(room.change(id, "vote", spy));
  assert(room.change(spy, "vote", others[0]));
  const restored = new Room(structuredClone(room.snapshot()));
  assert(!restored.change(spy, "guess", "Zoo"));
  assert(!restored.change(spy, "guess", "Chameleon"));
  assert(restored.change(spy, "guess", location));
  assert.equal(restored.view(spy).scores[spy], 1);
  assert(restored.change("a", "lobby", null));
  assert(restored.change("a", "pack", "locations"));
  assert(restored.change("a", "start", null));
  assert(restored.view("a").round!.locations.includes("Zoo"));
});
test("host permissions, minimum, validation and handoff", () => {
  const r = new Room();
  for (const id of ["a", "b", "a"])
    r.join({ id, displayName: id, username: id, avatar: null });
  assert.equal(r.state.players.length, 2);
  assert.equal(r.change("a", "start", null), false);
  assert.equal(r.change("b", "minutes", 5), false);
  assert.equal(r.change("a", "minutes", 7), false);
  assert.equal(r.change("a", "pack", "unknown"), false);
  r.join({ id: "c", displayName: "c", username: "c", avatar: null });
  assert(r.change("a", "minutes", 6));
  assert(r.change("a", "start", null));
  assert(!r.change("b", "end", null));
  assert(r.change("a", "end", null));
  r.leave("a");
  assert(!r.change("a", "start", null));
  r.leave("a");
  assert(r.view("b").assignment);
  assert(r.change("b", "vote", "c"));
  assert(r.change("c", "vote", "b"));
  assert(r.change("b", "lobby", null));
  assert.equal(r.state.minutes, 6);
  assert(r.change("b", "minutes", 10));
});

import { locations } from "./locations.js";
test("30 locations with seven unique jobs each", () => {
  assert.equal(new Set(locations.map((l) => l.location)).size, 30);
  for (const { roles } of locations) {
    assert.equal(roles.length, 7);
    assert.equal(new Set(roles).size, 7);
  }
});
for (let n = 3; n <= 8; n++)
  test(n + " seats: private deal, restore and reset", () => {
    let room = new Room();
    const people = Array.from({ length: n }, (_, i) => ({
      id: String(i),
      displayName: String(i),
      username: String(i),
      avatar: null,
    }));
    people.forEach((p) => assert(room.join(p)));
    const extra = { ...people[0], id: "extra" };
    if (n === 8) assert(!room.join(extra));
    assert(!room.change("1", "start", null));
    for (let round = 0; round < 4; round++) {
      assert(room.change("0", "start", null));
      assert(!room.change("0", "start", null));
      assert(!room.change("1", "end", null));
      assert(!room.join(extra));
      const views = people.map((p) => room.view(p.id));
      const spy = views.filter((v) => v.assignment?.isSpy);
      assert.equal(spy.length, 1);
      assert.deepEqual(spy[0].assignment, {
        isSpy: true,
        location: null,
        role: null,
      });
      for (const v of views)
        assert.deepEqual(
          v.round?.locations,
          locations.map((l) => l.location),
        );
      assert.equal(spy[0].round?.results, null);
      assert(!("location" in spy[0].round!));
      const others = views.map((v) => v.assignment!).filter((a) => !a.isSpy);
      assert.equal(new Set(others.map((a) => a.location)).size, 1);
      assert.equal(new Set(others.map((a) => a.role)).size, n - 1);
      const pack = locations.find((l) => l.location === others[0].location)!;
      assert(others.every((a) => pack.roles.includes(a.role)));
      room = new Room(structuredClone(room.snapshot()));
      assert.deepEqual(
        people.map((p) => room.view(p.id)),
        views,
      );
      assert(room.change("0", "end", null));
      for (let i = 0; i < n; i++)
        assert(room.change(String(i), "vote", String((i + 1) % n)));
      assert.equal(room.view("0").round?.results?.outcome, "tie");
      assert(room.change("0", "lobby", null));
      assert.equal(room.snapshot().assignments.size, 0);
    }
  });

test("waiting room chat is scoped, validated, restored and cleared on start", () => {
  const room = new Room();
  for (const id of ["a", "b", "c"])
    room.join({ id, displayName: id, username: id, avatar: null });
  for (const value of [
    "   ",
    null,
    { name: "a", text: "spoof" },
    "x".repeat(241),
  ])
    assert(!room.change("b", "chat", value));
  assert(!room.change("outsider", "chat", "hello"));
  assert(room.change("b", "chat", " hello "));
  assert(!room.change("b", "chat", "spam"));
  const restored = new Room(structuredClone(room.snapshot()));
  assert.equal(restored.view("a").messages[0].name, "b");
  assert.equal(restored.view("a").messages[0].text, "hello");
  assert.equal(new Room().state.messages.length, 0);
  assert(restored.change("a", "start", null));
  assert(!restored.change("c", "chat", "secret"));
  assert(restored.change("a", "end", null));
  assert.equal(restored.state.messages.length, 0);
});

function startRound() {
  const room = new Room();
  for (const id of ["a", "b", "c", "d"])
    room.join({ id, username: id, displayName: id, avatar: null });
  assert(room.change("a", "start", null));
  const { spy, location, endsAt } = room.snapshot().round!;
  const [x, y, z] = ["a", "b", "c", "d"].filter((id) => id !== spy);
  return { room, spy, x, y, z, location, endsAt };
}
for (const correct of [true, false])
  test("deadline, private locked votes and spy guess " + correct, () => {
    const { room, spy, x, y, z, location, endsAt } = startRound();
    assert(!room.expire(endsAt - 1));
    assert(!room.change(x, "vote", spy));
    assert(room.expire(endsAt));
    assert(!room.expire(endsAt + 1));
    assert(!room.change(x, "vote", x));
    assert(!room.change(x, "vote", "fake"));
    assert(room.change(x, "vote", spy));
    assert(!room.change(x, "vote", y));
    assert.equal(room.view(y).round?.vote, null);
    assert(room.change(y, "vote", spy));
    assert(room.change(z, "vote", y));
    assert.equal(room.view(x).round?.phase, "voting");
    assert(room.change(spy, "vote", z));
    const restored = new Room(structuredClone(room.snapshot()));
    const view = restored.view(spy).round!;
    assert.equal(view.phase, "guessing");
    assert.equal(view.results, null);
    assert(!restored.change(x, "guess", location));
    assert(!restored.change(spy, "guess", "fake"));
    assert(
      restored.change(
        spy,
        "guess",
        correct ? location : view.locations.find((l) => l !== location),
      ),
    );
    assert(!restored.change(spy, "guess", location));
    assert.deepEqual(restored.view(x).scores, {
      [x]: 1,
      [y]: 1,
      [spy]: Number(correct),
    });
    assert(!restored.change("b", "lobby", null));
    assert(restored.change("a", "lobby", null));
    assert(restored.change("a", "start", null));
    assert.equal(restored.view(x).scores[x], 1);
  });
test("wrong accusation and tied leaders award only the spy", () => {
  for (const tie of [true, false]) {
    const { room, spy, x, y, z } = startRound();
    assert(room.change("a", "end", null));
    for (const [voter, target] of [
      [spy, x],
      [y, x],
      [x, spy],
      [z, tie ? spy : x],
    ])
      assert(room.change(voter, "vote", target));
    assert.deepEqual(room.view(x).scores, { [spy]: 2 });
    assert.equal(room.view(y).round?.results?.outcome, tie ? "tie" : "escaped");
  }
});
test("a departed voter or spy cannot block resolution", () => {
  const { room, spy, x, y, z } = startRound();
  room.change("a", "end", null);
  room.change(x, "vote", spy);
  room.change(y, "vote", spy);
  room.change(spy, "vote", x);
  room.leave(z);
  assert.equal(room.view(x).round?.phase, "guessing");
  room.leave(spy);
  assert.equal(room.view(x).round?.phase, "results");
  assert.equal(room.view(x).scores[x], 1);
});

test("mock seats have distinct names and retain them when rejoining a round", () => {
  const r = new Room();
  const players = Array.from({ length: 8 }, (_, i) => ({
    id: String(i),
    username: "",
    displayName: "",
    avatar: null,
  }));
  players.forEach((p) => assert(r.join(p)));
  const names = r.state.players.map((p) => p.displayName);
  assert.equal(new Set(names).size, 8);
  assert(names.every((n) => n && !n.startsWith("Agent ")));
  assert(r.change("0", "start", null));
  r.leave("2");
  assert(r.join(players[2]));
  assert.equal(r.state.players.at(-1)?.displayName, names[2]);
});
