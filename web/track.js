// Tracking, team split and running numbers. No browser APIs in here, so it runs under node for the tests.
// Boxes are [x1, y1, x2, y2] as fractions of the frame (0..1), times are seconds.

export const iou = (a, b) => {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  if (w <= 0 || h <= 0) return 0;
  const inter = w * h;
  return inter / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter);
};
const foot = (b) => [(b[0] + b[2]) / 2, b[3]];
const height = (b) => b[3] - b[1];

export class Tracker {
  constructor({ lose = 1.2, confirm = 3 } = {}) { this.lose = lose; this.confirm = confirm; this.tracks = []; this.next = 1; }

  // Each detection goes to the track it overlaps most; a detection nobody claims starts a new track.
  update(dets, t) {
    const pairs = [];
    this.tracks.forEach((tr, i) => dets.forEach((d, j) => {
      const overlap = iou(tr.box, d.box);
      const [fx, fy] = foot(tr.box), [gx, gy] = foot(d.box);
      const gap = Math.hypot(fx - gx, fy - gy) / Math.max(1e-6, height(tr.box));
      // Overlap first, closeness as a fallback. A slow device analyses few frames a second, so the
      // distance a player may have moved between two of them grows with the time that passed.
      const reach = Math.min(2.2, 0.5 + (t - tr.seen) * 4);
      const score = overlap > 0.15 ? overlap + 1 : gap < reach ? 1 - gap / reach : 0;
      if (score > 0) pairs.push([score, i, j]);
    }));
    pairs.sort((a, b) => b[0] - a[0]);
    const usedT = new Set(), usedD = new Set();
    for (const [, i, j] of pairs) {
      if (usedT.has(i) || usedD.has(j)) continue;
      usedT.add(i); usedD.add(j);
      this.move(this.tracks[i], dets[j], t);
    }
    dets.forEach((d, j) => {
      if (!usedD.has(j)) this.tracks.push({ id: this.next++, box: d.box, color: d.color, seen: t, born: t, hits: 1, metres: 0, speed: 0, team: -1 });
    });
    this.tracks = this.tracks.filter((tr) => t - tr.seen <= this.lose);
    return this.live(t);
  }

  move(tr, d, t) {
    const dt = t - tr.seen, [ax, ay] = foot(tr.box), [bx, by] = foot(d.box);
    // Distance in body heights, turned into metres with an average height of 1.75 m.
    // Anything faster than a sprint (11 m/s) is a tracking jump, not a player, and is not counted.
    const h = (height(tr.box) + height(d.box)) / 2, metres = (Math.hypot(bx - ax, (by - ay) * 2) / Math.max(1e-6, h)) * 1.75;
    if (dt > 0 && metres / dt <= 11) { tr.metres += metres; tr.speed = tr.speed * 0.6 + (metres / dt) * 0.4; }
    if (d.color && tr.color) tr.color = tr.color.map((v, k) => v * 0.85 + d.color[k] * 0.15);
    else if (d.color) tr.color = d.color;
    tr.box = d.box; tr.seen = t; tr.hits++;
  }

  live(t) { return this.tracks.filter((tr) => tr.hits >= this.confirm && t - tr.seen < 0.35); }
}

// Two-way split of shirt colours. Centres carry over between calls so "team 0" stays the same team.
export function splitTeams(tracks, centres) {
  const pts = tracks.filter((tr) => tr.color);
  if (pts.length < 4) return centres;
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const settle = (start) => {
    let c = start.map((v) => [...v]), cost = 0;
    for (let round = 0; round < 6; round++) {
      const sum = [[0, 0, 0, 0], [0, 0, 0, 0]]; cost = 0;
      for (const p of pts) { const a = d2(p.color, c[0]), b = d2(p.color, c[1]), k = a <= b ? 0 : 1; p.team = k; cost += Math.min(a, b); for (let i = 0; i < 3; i++) sum[k][i] += p.color[i]; sum[k][3]++; }
      c = c.map((v, k) => (sum[k][3] ? sum[k].slice(0, 3).map((x) => x / sum[k][3]) : v));
    }
    return { c, cost, small: Math.min(...[0, 1].map((k) => pts.filter((p) => p.team === k).length)) };
  };
  if (!centres) {
    // Try every pair of players as the starting point and keep the tightest split that puts at least
    // a quarter of the players on each side. One referee in a third colour then cannot become "a team".
    let best = null;
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
      const r = settle([pts[i].color, pts[j].color]);
      if (r.small >= pts.length / 4 && (!best || r.cost < best.cost)) best = r;
    }
    if (!best) return null;
    centres = best.c;
  }
  return settle(centres).c;
}
// Everything the side panel shows is added up here, one analysed frame at a time.
export class Stats {
  constructor(cols = 32, rows = 18) { this.cols = cols; this.rows = rows; this.reset(); }
  reset() {
    this.frames = 0; this.ballFrames = 0; this.sumPlayers = 0; this.maxPlayers = 0;
    this.near = [0, 0]; this.side = [[0, 0], [0, 0]];                     // side[team] = [frames in left half, right half]
    this.heat = [new Float32Array(this.cols * this.rows), new Float32Array(this.cols * this.rows), new Float32Array(this.cols * this.rows)];
    this.players = new Map(); this.trail = []; this.series = [];
  }
  add(live, ball, t) {
    this.frames++; this.sumPlayers += live.length; this.maxPlayers = Math.max(this.maxPlayers, live.length);
    for (const tr of live) {
      const [x, y] = foot(tr.box), cell = Math.min(this.rows - 1, Math.floor(y * this.rows)) * this.cols + Math.min(this.cols - 1, Math.floor(x * this.cols));
      this.heat[2][cell]++;
      if (tr.team >= 0) { this.heat[tr.team][cell]++; this.side[tr.team][x < 0.5 ? 0 : 1]++; }
      this.players.set(tr.id, { id: tr.id, team: tr.team, metres: tr.metres, speed: tr.speed, time: tr.seen - tr.born });
    }
    if (ball) {
      this.ballFrames++;
      const [bx, by] = [(ball.box[0] + ball.box[2]) / 2, (ball.box[1] + ball.box[3]) / 2];
      this.trail.push([bx, by, t]);
      // The ball counts as "with" a team only when a player of that team is within one body height of it.
      let best = null, bestGap = 1;
      for (const tr of live) {
        if (tr.team < 0) continue;
        const gap = Math.hypot((tr.box[0] + tr.box[2]) / 2 - bx, (tr.box[1] + tr.box[3]) / 2 - by) / Math.max(1e-6, height(tr.box));
        if (gap < bestGap) { bestGap = gap; best = tr; }
      }
      if (best) this.near[best.team]++;
    }
    while (this.trail.length && t - this.trail[0][2] > 2.5) this.trail.shift();
    if (!this.series.length || t - this.series[this.series.length - 1][0] >= 1) this.series.push([t, live.length, ball ? 1 : 0]);
  }
  summary() {
    const pct = (a, b) => (a + b ? Math.round((a / (a + b)) * 100) : null);
    return {
      frames: this.frames, avgPlayers: this.frames ? this.sumPlayers / this.frames : 0, maxPlayers: this.maxPlayers,
      ballSeen: this.frames ? Math.round((this.ballFrames / this.frames) * 100) : 0, ballFrames: this.ballFrames,
      nearTeam0: pct(this.near[0], this.near[1]), nearFrames: this.near[0] + this.near[1],
      rightHalf: this.side.map(([l, r]) => pct(r, l)),
      movers: [...this.players.values()].filter((p) => p.time >= 2).sort((a, b) => b.metres - a.metres),
    };
  }
}
