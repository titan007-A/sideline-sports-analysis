import { load, detect } from "./detect.js";
import { Tracker, Stats, splitTeams } from "./track.js";

const $ = (id) => document.getElementById(id);
const video = $("video"), overlay = $("overlay"), g = overlay.getContext("2d");

// What changes with the sport: whether a two-team split makes sense, which extra objects to draw, and what to warn about.
const SPORTS = {
  football: { name: "Football", teams: true, extra: [], note: "In wide shots the ball is only a few pixels, so it is seen in a minority of frames." },
  basketball: { name: "Basketball", teams: true, extra: [], note: "The ball is often hidden by hands and bodies. Close, steady camera angles work best." },
  cricket: { name: "Cricket", teams: false, extra: ["bat"], note: "The ball is too small and fast to follow. Fielders, batters and the bat are tracked." },
  tennis: { name: "Tennis", teams: false, extra: ["racket"], note: "Players and rackets are tracked. The ball shows up now and then at broadcast angles." },
  badminton: { name: "Badminton", teams: false, extra: ["racket"], note: "Players and rackets are tracked. The shuttle cannot be detected by this model." },
  volleyball: { name: "Volleyball", teams: true, extra: [], note: "Works best from behind the court. The ball is seen well when it is in the air." },
  hockey: { name: "Hockey", teams: true, extra: [], note: "Players are tracked. Sticks, and the ball or puck, are not detected by this model." },
  other: { name: "Any other sport", teams: true, extra: [], note: "People are tracked in any video. Balls about the size of a football are picked up." },
};
for (const [k, s] of Object.entries(SPORTS)) $("sport").append(new Option(s.name, k));
$("sport").value = "basketball";

let model = null, tracker = new Tracker(), stats = new Stats(), centres = null;
let live = false, running = false, busy = false, stream = null, t0 = 0, lastT = -1, lastTeams = -9, ms = 0, shown = { live: [], ball: null, extras: [] }, heatTeam = 2;
const layers = { boxes: true, ids: true, ball: true, heat: false };
const sport = () => SPORTS[$("sport").value];
const split = () => $("teams").checked;
// Rings on the video use two fixed colours that are easy to tell apart; the real shirt colour is shown in the side panel.
const teamCss = (k) => (!split() || k < 0 ? "#ffffff" : k === 0 ? "#ff5a5f" : "#3ddc97");
const kitCss = (k) => (centres && split() ? `rgb(${centres[k].map(Math.round).join(",")})` : "#888");

// ---------- sources ----------
function stop() {
  running = false;
  stream?.getTracks().forEach((tr) => tr.stop()); stream = null;
  video.pause(); video.removeAttribute("src"); video.srcObject = null;
}
function reset() { tracker = new Tracker(); stats = new Stats(); centres = null; lastT = -1; lastTeams = -9; shown = { live: [], ball: null, extras: [] }; }

async function start(kind, make) {
  for (const b of document.querySelectorAll(".sources button")) b.classList.toggle("on", b.id === `src-${kind}`);
  try {
    stop(); reset();
    live = kind === "cam" || kind === "screen";
    const src = await make();
    if (src instanceof MediaStream) { stream = src; video.srcObject = src; stream.getVideoTracks()[0].addEventListener("ended", () => { stop(); status("Sharing stopped"); }); }
    else video.src = src;
    video.loop = false;
    await new Promise((ok, bad) => { video.onloadedmetadata = ok; video.onerror = () => bad(new Error("This video format is not supported by your browser")); });
    overlay.width = video.videoWidth; overlay.height = video.videoHeight;
    $("stage").style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;
    $("stage").classList.remove("empty");
    if (!model) {
      $("loading").hidden = false;
      model = await load((p) => ($("bar").style.width = `${p * 100}%`));
      $("loading").hidden = true;
    }
    await video.play();
    t0 = performance.now(); running = true;
    for (const id of ["play", "restart", "save-json", "save-png"]) $(id).disabled = false;
    $("seek").disabled = live; $("play").textContent = "Pause";
  } catch (e) {
    $("loading").hidden = true;
    status(e.name === "NotAllowedError" ? "Permission was not given" : e.message || String(e));
  }
}
$("src-sample").onclick = () => start("sample", () => { $("sport").value = "basketball"; sportChanged(); return "sample.mp4"; });
$("src-file").onclick = () => $("file").click();
$("file").onchange = () => { const f = $("file").files[0]; if (f) start("file", () => URL.createObjectURL(f)); $("file").value = ""; };
$("src-cam").onclick = () => start("cam", () => navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } }, audio: false }));
$("src-screen").onclick = () => start("screen", () => navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false }));
if (!navigator.mediaDevices?.getDisplayMedia) { $("src-screen").disabled = true; $("src-screen").title = "Screen sharing is not available in this browser"; }

// ---------- the loop ----------
// One frame is analysed at a time. While the model is busy the video keeps playing, so on a slow
// device fewer frames are analysed; the numbers are per analysed frame and stay correct.
async function step() {
  requestAnimationFrame(step);
  if (!running || busy || !model || video.paused || video.readyState < 2) return;
  const t = live ? (performance.now() - t0) / 1000 : video.currentTime;
  if (t === lastT) return;
  if (t < lastT) tracker = new Tracker();                       // the user seeked backwards: old tracks no longer apply
  lastT = t; busy = true;
  try {
    const began = performance.now();
    const dets = await detect(model, video, video.videoWidth, video.videoHeight, $("conf").value / 100);
    ms = ms ? ms * 0.8 + (performance.now() - began) * 0.2 : performance.now() - began;
    // tiny figures are the crowd; a figure cut off by the bottom edge is someone sitting in front of the camera
    const people = dets.filter((d) => d.kind === "person" && d.box[3] - d.box[1] > 0.06 && d.box[3] < 0.985);
    const balls = dets.filter((d) => d.kind === "ball" && d.box[2] - d.box[0] < 0.12).sort((a, b) => b.score - a.score);
    const now = tracker.update(people, t);
    if (split() && t - lastTeams > 0.5) { centres = splitTeams(tracker.tracks.filter((tr) => tr.hits >= 3), centres); lastTeams = t; }
    if (!split()) now.forEach((tr) => (tr.team = -1));
    stats.add(now, balls[0] || null, t);
    shown = { live: now, ball: balls[0] || null, extras: dets.filter((d) => sport().extra.includes(d.kind)) };
    draw(); panel();
  } catch (e) { status(`Stopped: ${e.message || e}`); running = false; }
  busy = false;
}
requestAnimationFrame(step);
video.addEventListener("ended", () => { status(`Finished. ${stats.frames} frames analysed`); $("play").textContent = "Play again"; });
video.addEventListener("timeupdate", () => { if (!live && video.duration) { $("seek").value = (video.currentTime / video.duration) * 1000; } clock(); });

// ---------- drawing ----------
function draw() {
  const W = overlay.width, H = overlay.height, u = Math.max(1.5, W / 640);
  g.clearRect(0, 0, W, H);
  if (layers.heat) heat(g, W, H, 0.55);
  if (layers.boxes) for (const tr of shown.live) {
    const [x1, , x2, y2] = tr.box, cx = ((x1 + x2) / 2) * W, rx = Math.max(10 * u, ((x2 - x1) * W) / 2);
    g.lineWidth = 3.2 * u; g.strokeStyle = "#000a"; g.beginPath(); g.ellipse(cx, y2 * H, rx, rx * 0.32, 0, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 2 * u; g.strokeStyle = teamCss(tr.team); g.beginPath(); g.ellipse(cx, y2 * H, rx, rx * 0.32, 0, 0, Math.PI * 2); g.stroke();
    if (layers.ids) {
      const label = String(tr.id); g.font = `700 ${11 * u}px Barlow, sans-serif`;
      const w = g.measureText(label).width + 8 * u, y = tr.box[1] * H - 16 * u;
      g.fillStyle = teamCss(tr.team); g.fillRect(cx - w / 2, y, w, 14 * u);
      g.fillStyle = "#000"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(label, cx, y + 7.5 * u);
    }
  }
  for (const e of shown.extras) { g.lineWidth = 1.5 * u; g.strokeStyle = "#fff"; g.setLineDash([6 * u, 4 * u]); g.strokeRect(e.box[0] * W, e.box[1] * H, (e.box[2] - e.box[0]) * W, (e.box[3] - e.box[1]) * H); g.setLineDash([]); }
  if (layers.ball) {
    const tr = stats.trail;
    for (let i = 1; i < tr.length; i++) {
      if (tr[i][2] - tr[i - 1][2] > 0.6) continue;              // do not join points across a long gap
      g.strokeStyle = `rgba(255,214,10,${i / tr.length})`; g.lineWidth = 2.5 * u;
      g.beginPath(); g.moveTo(tr[i - 1][0] * W, tr[i - 1][1] * H); g.lineTo(tr[i][0] * W, tr[i][1] * H); g.stroke();
    }
    if (shown.ball) {
      const b = shown.ball.box, r = Math.max(7 * u, ((b[2] - b[0]) * W) / 2 + 3 * u);
      g.lineWidth = 2.5 * u; g.strokeStyle = "#ffd60a"; g.beginPath(); g.arc(((b[0] + b[2]) / 2) * W, ((b[1] + b[3]) / 2) * H, r, 0, Math.PI * 2); g.stroke();
    }
  }
}
function heat(ctx, W, H, alpha) {
  const grid = stats.heat[heatTeam], max = Math.max(1, ...grid), cw = W / stats.cols, ch = H / stats.rows;
  for (let i = 0; i < grid.length; i++) {
    if (!grid[i]) continue;
    const k = Math.sqrt(grid[i] / max);
    ctx.fillStyle = `hsla(${50 - k * 50}, 100%, 55%, ${k * alpha + 0.08})`;
    ctx.fillRect((i % stats.cols) * cw, Math.floor(i / stats.cols) * ch, cw + 0.5, ch + 0.5);
  }
}

// ---------- side panel ----------
function panel() {
  const s = stats.summary(), teams = split() && centres;
  $("n-now").textContent = shown.live.length; $("n-avg").textContent = s.avgPlayers.toFixed(1); $("n-max").textContent = s.maxPlayers;
  $("team-card").hidden = !split();
  for (const k of [0, 1]) {
    $(`m${k}`).style.background = $(`near${k}`).style.background = $(`sw${k}`).style.borderColor = teamCss(k);
    $(`sw${k}`).style.background = kitCss(k); $(`sw${k}`).title = "Average shirt colour";
    $(`c${k}`).textContent = shown.live.filter((tr) => tr.team === k).length;
    $(`m${k}`).style.width = `${s.rightHalf[k] ?? 0}%`;
    $(`m${k}`).parentElement.title = s.rightHalf[k] == null ? "" : `${s.rightHalf[k]}% of the time in the right half`;
  }
  $("ball-seen").textContent = `${s.ballSeen}%`;
  const enough = teams && s.nearFrames >= 15;
  $("near").hidden = !enough;
  if (enough) { $("near0").style.width = `${s.nearTeam0}%`; $("near1").style.width = `${100 - s.nearTeam0}%`; }
  $("near-text").textContent = !split() ? "Turn on Split teams to see which side is near the ball."
    : enough ? `Team A ${s.nearTeam0}% · Team B ${100 - s.nearTeam0}% of the ${s.nearFrames} frames where a player was right next to the ball. With the ball seen in only ${s.ballSeen}% of frames, treat this as a hint.`
    : "Ball share appears once the ball has been seen next to players in enough frames.";
  const rows = s.movers.slice(0, 6).map((p) => {
    const tr = document.createElement("tr"), a = document.createElement("td"), b = document.createElement("td"), dot = document.createElement("i");
    dot.style.background = teamCss(p.team); a.append(dot, `Player ${p.id}`); b.textContent = `${p.metres.toFixed(0)} m`; tr.append(a, b);
    return tr;
  });
  if (rows.length) $("movers").tBodies[0].replaceChildren(...rows);
  const hc = $("heat").getContext("2d"); hc.clearRect(0, 0, 320, 180); heat(hc, 320, 180, 0.9);
  series();
  status(`${model.backend} · ${ms.toFixed(0)} ms a frame · ${stats.frames} analysed`);
}
function series() {
  const c = $("series").getContext("2d"), d = stats.series, W = 320, H = 90;
  c.clearRect(0, 0, W, H);
  if (d.length < 2) return;
  const max = Math.max(4, ...d.map((p) => p[1])), x = (i) => (i / (d.length - 1)) * (W - 8) + 4, y = (v) => H - 8 - (v / max) * (H - 20);
  c.strokeStyle = "#ffffff30"; c.lineWidth = 1; c.beginPath(); c.moveTo(0, y(max / 2)); c.lineTo(W, y(max / 2)); c.stroke();
  c.fillStyle = "#ffd60a"; d.forEach((p, i) => p[2] && c.fillRect(x(i) - 1, H - 4, 2, 4));          // ticks along the bottom: seconds with a ball
  c.strokeStyle = "#fff"; c.lineWidth = 2; c.beginPath(); d.forEach((p, i) => (i ? c.lineTo(x(i), y(p[1])) : c.moveTo(x(i), y(p[1])))); c.stroke();
  c.fillStyle = "#c5cdfb"; c.font = "11px Barlow, sans-serif"; c.fillText(String(max), 4, 11);
}
const status = (text) => ($("status").textContent = text);
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
function clock() { $("clock").textContent = live ? mmss((performance.now() - t0) / 1000) : `${mmss(video.currentTime)} / ${mmss(video.duration || 0)}`; }
setInterval(() => running && live && clock(), 500);

// ---------- controls ----------
function sportChanged() {
  $("sport-note").textContent = sport().note;
  $("teams").checked = sport().teams;
  $("status").title = sport().note;
}
$("sport").onchange = () => { sportChanged(); centres = null; if (running) status(sport().note); };
$("teams").onchange = () => { centres = null; lastTeams = -9; };
$("play").onclick = () => {
  if (video.ended) { reset(); video.currentTime = 0; }
  if (video.paused) { video.play(); $("play").textContent = "Pause"; } else { video.pause(); $("play").textContent = "Play"; }
};
$("restart").onclick = () => { reset(); t0 = performance.now(); draw(); };
$("seek").oninput = () => { if (video.duration) video.currentTime = ($("seek").value / 1000) * video.duration; };
for (const box of document.querySelectorAll("[data-layer]")) box.onchange = () => { layers[box.dataset.layer] = box.checked; draw(); };
for (const b of $("heat-pick").children) b.onclick = () => {
  heatTeam = +b.dataset.h;
  for (const o of $("heat-pick").children) o.setAttribute("aria-pressed", o === b);
  if (model && stats.frames) { panel(); draw(); }
};
function download(name, href) { const a = document.createElement("a"); a.href = href; a.download = name; a.click(); }
$("save-json").onclick = () => {
  const s = stats.summary();
  const data = { sport: sport().name, analysedFrames: s.frames, players: { average: +s.avgPlayers.toFixed(2), most: s.maxPlayers }, ball: { seenPercent: s.ballSeen, nearTeamAPercent: s.nearTeam0, framesNearAPlayer: s.nearFrames },
    teamColours: centres && split() ? centres.map((c) => c.map(Math.round)) : null, rightHalfPercent: s.rightHalf,
    distance: s.movers.map((p) => ({ player: p.id, team: p.team < 0 ? null : "AB"[p.team], metres: +p.metres.toFixed(1), secondsTracked: +p.time.toFixed(1) })),
    perSecond: stats.series.map(([t, n, ball]) => ({ t: +t.toFixed(1), players: n, ball: !!ball })), heatmap: { cols: stats.cols, rows: stats.rows, all: [...stats.heat[2]] } };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: "application/json" }));
  download("sideline-analysis.json", url); URL.revokeObjectURL(url);
};
$("save-png").onclick = () => {
  const c = document.createElement("canvas"); c.width = overlay.width; c.height = overlay.height;
  const x = c.getContext("2d"); x.drawImage(video, 0, 0, c.width, c.height); x.drawImage(overlay, 0, 0);
  download("sideline-frame.png", c.toDataURL("image/png"));
};
sportChanged();
