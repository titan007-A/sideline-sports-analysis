import test from "node:test";
import assert from "node:assert/strict";
import { Tracker, Stats, splitTeams, iou } from "../web/track.js";

const box = (x, y = 0.5, w = 0.05, h = 0.2) => [x - w / 2, y - h, x + w / 2, y];
const det = (x, color = [200, 30, 30]) => ({ box: box(x), color });

test("iou of a box with itself is 1 and of distant boxes is 0", () => {
  assert.equal(iou(box(0.2), box(0.2)), 1);
  assert.equal(iou(box(0.2), box(0.8)), 0);
});

test("a player keeps the same id while walking across the frame", () => {
  const tr = new Tracker(); let live = [];
  for (let i = 0; i < 20; i++) live = tr.update([det(0.2 + i * 0.01)], i / 10);
  assert.equal(live.length, 1);
  assert.equal(live[0].id, 1);
});

test("two players who stay apart never swap ids", () => {
  const tr = new Tracker(); let live = [];
  for (let i = 0; i < 15; i++) live = tr.update([det(0.2 + i * 0.005), det(0.8 - i * 0.005)], i / 10);
  const left = live.find((t) => t.box[0] < 0.5), right = live.find((t) => t.box[0] > 0.5);
  assert.equal(left.id, 1); assert.equal(right.id, 2);
});

test("a one-frame false detection is never shown", () => {
  const tr = new Tracker();
  assert.equal(tr.update([det(0.5)], 0).length, 0);
  assert.equal(tr.update([], 0.1).length, 0);
});

test("a track is dropped after the player has been gone for a while", () => {
  const tr = new Tracker({ lose: 1 });
  for (let i = 0; i < 5; i++) tr.update([det(0.5)], i / 10);
  tr.update([], 3);
  assert.equal(tr.tracks.length, 0);
});

test("distance grows with movement, and a teleport is not counted", () => {
  const tr = new Tracker();
  for (let i = 0; i < 11; i++) tr.update([det(0.2 + i * 0.01)], i / 10);      // 0.1 of the frame = half a body height = about 0.9 m
  const walked = tr.tracks[0].metres;
  assert.ok(walked > 0.7 && walked < 1.1, `got ${walked}`);
  tr.move(tr.tracks[0], det(0.9), 1.05);                                     // across the frame in 50 ms
  assert.equal(tr.tracks[0].metres, walked);
});

test("shirt colours split into two teams and the labels stay put", () => {
  const reds = [0, 1, 2].map(() => ({ color: [210, 30 + Math.random() * 10, 30], team: -1 }));
  const blues = [0, 1, 2].map(() => ({ color: [30, 40, 200 + Math.random() * 10], team: -1 }));
  let centres = splitTeams([...reds, ...blues], null);
  assert.ok(reds.every((r) => r.team === reds[0].team) && blues.every((b) => b.team === blues[0].team));
  assert.notEqual(reds[0].team, blues[0].team);
  const before = reds[0].team;
  centres = splitTeams([...blues, ...reds], centres);
  assert.equal(reds[0].team, before);
});

test("stats: ball share only counts frames where a player is next to the ball", () => {
  const s = new Stats();
  const p = { id: 1, box: box(0.3), team: 0, seen: 1, born: 0, metres: 3, speed: 1 };
  s.add([p], { box: [0.29, 0.38, 0.31, 0.42] }, 0);     // ball at the player's chest
  s.add([p], { box: [0.89, 0.08, 0.91, 0.12] }, 0.1);   // ball far away: seen, but with nobody
  s.add([p], null, 0.2);
  const out = s.summary();
  assert.equal(out.ballSeen, 67);
  assert.equal(out.nearFrames, 1);
  assert.equal(out.nearTeam0, 100);
  assert.deepEqual(out.rightHalf, [0, null]);
});
