// Draws the tracks from data/tracks.json on top of the original clip.
// Nothing is baked into the video, which is why the layers can be switched off.

const $ = (id) => document.getElementById(id);
const video = $("video"), canvas = $("overlay"), ctx = canvas.getContext("2d");
const show = { players: true, ids: true, ball: true, trail: true, holder: true, boxes: false };
let data, followed = null, frame = 0;

const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const teamOf = (id) => data.teams[id] || 0;
const colorOf = (team) => (team ? data.team_colors[team] : [150, 150, 150]);
const inkOn = (c) => (c[0] + c[1] + c[2] > 380 ? "#111" : "#fff");

fetch("data/tracks.json").then((r) => r.json()).then((d) => {
  data = d;
  canvas.width = d.width;
  canvas.height = d.height;
  setup();
  $("loading").remove();
  draw();
}).catch(() => ($("loading").textContent = "Could not load the tracks."));

function setup() {
  const [c1, c2] = [data.team_colors[1], data.team_colors[2]];
  for (const [id, c] of [["sw1", c1], ["sw2", c2], ["m1", c1], ["m2", c2]]) $(id).style.background = rgb(c);

  const found = data.frames.filter((f) => f.b).length;
  $("ballpct").textContent = `${Math.round((100 * found) / data.frames.length)}%`;

  const body = $("players").tBodies[0];
  // The tracker hands out a new number whenever it loses someone, so only the longest tracks are listed.
  for (const p of [...data.players].sort((x, y) => y.seconds_on_screen - x.seconds_on_screen).slice(0, 12)) {
    const tr = body.insertRow();
    tr.dataset.id = p.id;
    tr.innerHTML = `<td>${p.id}</td><td><i class="chip" style="background:${rgb(colorOf(p.team))}"></i>${p.team}</td><td>${p.seconds_on_screen} s</td><td>${p.seconds_with_ball} s</td><td>${p.passes}</td>`;
    tr.onclick = () => follow(p.id);
  }

  for (const e of data.events) {
    const li = document.createElement("li");
    li.dataset.frame = e.frame;
    li.innerHTML = `<time>${e.time.toFixed(1)} s</time><span class="${e.type === "pass" ? "" : "turn"}">${e.type === "pass" ? "Pass" : "Turnover"}</span><span>#${e.from} → #${e.to}</span>`;
    li.onclick = () => seek(e.frame - Math.round(data.fps));
    $("events").append(li);
  }
  if (!data.events.length) $("events").innerHTML = "<li>No change of holder was picked up in this clip.</li>";
  drawStrip();
}

// One column per frame, coloured by the team holding the ball.
function drawStrip() {
  const strip = $("strip"), s = strip.getContext("2d"), n = data.frames.length;
  strip.width = n;
  data.frames.forEach((f, i) => {
    const team = f.h == null ? 0 : teamOf(f.h);
    if (!team) return;
    s.fillStyle = rgb(colorOf(team));
    s.fillRect(i, 0, 1, 28);
  });
  for (const e of data.events) {
    s.fillStyle = e.type === "pass" ? "#17181a" : "#d9480f";
    s.fillRect(e.frame - 1, 0, e.type === "pass" ? 2 : 3, 28);
  }
}

function follow(id) {
  followed = followed === id ? null : id;
  for (const tr of $("players").tBodies[0].rows) tr.classList.toggle("on", +tr.dataset.id === followed);
  draw();
}

function seek(f) {
  video.currentTime = Math.max(0, f) / data.fps;
}

function ring(box, color, id, strong) {
  const [x1, , x2, y2] = box, cx = (x1 + x2) / 2, w = x2 - x1;
  ctx.beginPath();
  ctx.ellipse(cx, y2, w * 0.75, w * 0.26, 0, -0.25 * Math.PI, 1.25 * Math.PI);
  ctx.lineWidth = strong ? 4 : 2.5;
  ctx.strokeStyle = inkOn(color) === "#111" ? "#000b" : "#fffc"; // contrast line under the ring
  ctx.stroke();
  ctx.lineWidth = strong ? 3 : 1.5;
  ctx.strokeStyle = rgb(color);
  ctx.stroke();
  if (id != null) {
    ctx.font = "600 13px Archivo, sans-serif";
    const tw = ctx.measureText(id).width + 8;
    ctx.fillStyle = rgb(color);
    ctx.fillRect(cx - tw / 2, y2 + 5, tw, 16);
    ctx.fillStyle = inkOn(color);
    ctx.textAlign = "center";
    ctx.fillText(id, cx, y2 + 17);
  }
}

function draw() {
  if (!data) return;
  const f = data.frames[Math.min(frame, data.frames.length - 1)];
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (show.players) {
    for (const [id, x1, y1, x2, y2] of f.p) {
      const team = teamOf(id), color = colorOf(team), dim = followed != null && id !== followed;
      ctx.globalAlpha = dim ? 0.25 : 1;
      if (show.boxes) {
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = rgb(color);
        ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
      } else ring([x1, y1, x2, y2], color, show.ids && team ? id : null, id === followed);
      if (show.holder && f.h === id) {
        const cx = (x1 + x2) / 2;
        ctx.beginPath();
        ctx.moveTo(cx, y1 - 4); ctx.lineTo(cx - 8, y1 - 18); ctx.lineTo(cx + 8, y1 - 18); ctx.closePath();
        ctx.fillStyle = "#ffd500"; ctx.fill();
        ctx.lineWidth = 1; ctx.strokeStyle = "#000"; ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  if (show.trail) {
    const from = Math.max(0, frame - 14);
    ctx.lineCap = "round";
    for (let i = from + 1; i <= frame; i++) {
      const a = data.frames[i - 1].b, b = data.frames[i].b;
      if (!a || !b) continue;
      ctx.beginPath();
      ctx.moveTo((a[0] + a[2]) / 2, (a[1] + a[3]) / 2);
      ctx.lineTo((b[0] + b[2]) / 2, (b[1] + b[3]) / 2);
      ctx.lineWidth = 1 + (3 * (i - from)) / 14;
      ctx.strokeStyle = `rgba(255,120,0,${(i - from) / 14})`;
      ctx.stroke();
    }
  }
  if (show.ball && f.b) {
    ctx.beginPath();
    ctx.arc((f.b[0] + f.b[2]) / 2, (f.b[1] + f.b[3]) / 2, 9, 0, 2 * Math.PI);
    ctx.lineWidth = f.b[4] ? 1.2 : 2.5; // thin = filled in, thick = seen by the model
    ctx.strokeStyle = "#ff7800";
    ctx.stroke();
  }
  status();
}

function status() {
  const n = data.frames.length;
  $("cursor").style.left = `${(100 * frame) / n}%`;
  $("time").textContent = `${(frame / data.fps).toFixed(1)} s`;

  // Counters run with the clip. Before it starts, show the totals.
  const upTo = frame < 2 ? n : frame + 1;
  let a = 0, b = 0;
  for (let i = 0; i < upTo; i++) {
    const t = data.frames[i].h == null ? 0 : teamOf(data.frames[i].h);
    if (t === 1) a++; else if (t === 2) b++;
  }
  const total = a + b || 1, share = Math.round((100 * a) / total);
  $("p1").textContent = a + b ? `${share}%` : "–";
  $("p2").textContent = a + b ? `${100 - share}%` : "–";
  $("m1").style.width = `${share}%`;
  $("m2").style.width = `${100 - share}%`;
  const done = data.events.filter((e) => e.frame < upTo);
  $("passes").textContent = done.filter((e) => e.type === "pass").length;
  $("turns").textContent = done.filter((e) => e.type !== "pass").length;
  $("sofar").textContent = frame < 2 ? "whole clip" : "so far";
  for (const li of $("events").children) li.classList.toggle("past", +li.dataset.frame < frame);
}

// requestVideoFrameCallback gives the exact frame on screen; timeupdate is the fallback.
function onFrame(_, meta) {
  frame = Math.round(meta.mediaTime * data.fps);
  draw();
  video.requestVideoFrameCallback(onFrame);
}
video.addEventListener("loadeddata", () => {
  if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(onFrame);
  else video.addEventListener("timeupdate", () => { if (data) { frame = Math.round(video.currentTime * data.fps); draw(); } });
});
video.addEventListener("seeked", () => { if (data) { frame = Math.round(video.currentTime * data.fps); draw(); } });
video.addEventListener("play", () => ($("play").textContent = "Pause"));
video.addEventListener("pause", () => ($("play").textContent = "Play"));
video.addEventListener("ended", () => ($("play").textContent = "Replay"));

const toggle = () => (video.paused ? video.play() : video.pause());
$("play").onclick = toggle;
canvas.onclick = toggle;
$("speed").onchange = (e) => (video.playbackRate = +e.target.value);
$("timeline").onclick = (e) => {
  const box = e.currentTarget.getBoundingClientRect();
  seek(Math.floor(((e.clientX - box.left) / box.width) * data.frames.length));
};
$("toggles").onchange = (e) => { show[e.target.dataset.k] = e.target.checked; draw(); };
addEventListener("keydown", (e) => {
  if (e.code === "Space" && e.target === document.body) { e.preventDefault(); toggle(); }
  if (e.code === "ArrowRight") seek(frame + 1);
  if (e.code === "ArrowLeft") seek(frame - 1);
});
