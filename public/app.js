import { createClient } from "https://cdn.jsdelivr.net/npm/@insforge/sdk@1.5.2/+esm";
import { PoseLandmarker, FilesetResolver } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm";

const DAYS = 30, MAX_STRIKES = 2, DAILY = 50; // push-ups drive the 30-day challenge
const EX = {
  pushup: { name: "Push-ups", one: "push-up", session: 25, daily: 50, f: { am: "am", pm: "pm", video: "video" } },
  situp: { name: "Sit-ups", one: "sit-up", session: 15, daily: 30, f: { am: "sam", pm: "spm", video: "svideo" } },
};
let ex = "pushup";
const X = () => EX[ex];
const DOWN = 100, UP = 160; // push-up elbow angles in degrees: tune if reps are missed or double counted
const SIT_UP = 75, SIT_DOWN = 115; // sit-up hip angle (shoulder-hip-knee): small when sitting up, large when lying back
const WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const MODEL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
const $ = (s) => document.querySelector(s);
const ymd = (d) => d.toLocaleDateString("en-CA");
const todayKey = () => ymd(new Date());
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const tot = (t = {}) => (t.am || 0) + (t.pm || 0) + (t.video || 0); // push-ups only
const xtot = (t = {}, e = ex) => { const f = EX[e].f; return (t[f.am] || 0) + (t[f.pm] || 0) + (t[f.video] || 0); };

// ---------- InsForge client ----------
const oauthReturn = location.search.includes("insforge_code"); // read before the SDK cleans the URL
const cfg = await (await fetch("/api/config")).json();
const insforge = createClient({ baseUrl: cfg.url, anonKey: cfg.anonKey });
const db = insforge.database;
let U = null, S = null;

// ---------- sign in / sign up ----------
let authMode = "in";
const authMsg = (m) => ($("#authMsg").textContent = m || "");
function setMode(m) {
  authMode = m;
  $("#nameRow").hidden = m !== "up"; $("#codeRow").hidden = m !== "verify"; $("#pwRow").hidden = m === "verify";
  $("#authGo").textContent = m === "in" ? "Sign in" : m === "up" ? "Create account" : "Verify email";
  $("#authSwap").textContent = m === "in" ? "No account? Create one" : "Have an account? Sign in";
  $("#authSwap").hidden = m === "verify";
}
$("#authSwap").onclick = () => { setMode(authMode === "in" ? "up" : "in"); authMsg(); };
$("#google").onclick = () => insforge.auth.signInWithOAuth("google", { redirectTo: location.origin + "/" });
$("#signout").onclick = async () => { await insforge.auth.signOut(); location.reload(); };
$("#authForm").addEventListener("submit", async (e) => {
  e.preventDefault(); authMsg("Working…");
  const email = $("#aEmail").value.trim(), password = $("#aPass").value;
  let r;
  if (authMode === "in") r = await insforge.auth.signInWithPassword({ email, password });
  else if (authMode === "up") r = await insforge.auth.signUp({ email, password, name: $("#aName").value.trim() || undefined, redirectTo: location.origin + "/" });
  else r = await insforge.auth.verifyEmail({ email, otp: $("#aCode").value.trim() });
  if (r.error) return authMsg(r.error.message || "Something went wrong.");
  if (authMode === "up" && !r.data?.accessToken) { setMode("verify"); return authMsg("Check your email. Enter the 6-digit code here, or click the link and then sign in."); }
  authMsg(); boot();
});

async function getUser() {
  for (let i = 0; i < (oauthReturn ? 8 : 1); i++) {
    const { data } = await insforge.auth.getCurrentUser();
    const u = data?.user || (data?.id ? data : null);
    if (u) return u;
    await new Promise((r) => setTimeout(r, 400));
  }
  return null;
}

// ---------- data (InsForge database) ----------
const T = () => S.sessions[todayKey()] || (S.sessions[todayKey()] = { am: 0, pm: 0, video: 0, sam: 0, spm: 0, svideo: 0 });
const dbErr = (m) => { $("#dbErr").hidden = !m; $("#dbErr").textContent = m || ""; };
let timer;
const save = () => { clearTimeout(timer); timer = setTimeout(persist, 500); };
async function persist() {
  clearTimeout(timer);
  if (!U) return;
  const t = T();
  const a = await db.from("challenge_state").upsert({ user_id: U.id, email: U.email, day: S.day, strikes: S.strikes,
    last_date: S.lastDate, notice: S.notice || "", am_time: S.amTime, pm_time: S.pmTime, updated_at: new Date().toISOString() });
  const b = await db.from("daily_progress").upsert({ user_id: U.id, day_date: todayKey(), am: t.am || 0, pm: t.pm || 0, video: t.video || 0,
    sit_am: t.sam || 0, sit_pm: t.spm || 0, sit_video: t.svideo || 0, credited: !!t.credited });
  const err = a.error || b.error;
  dbErr(err ? "Could not save your progress: " + err.message : "");
}
addEventListener("pagehide", persist);

async function boot() {
  U = await getUser();
  document.body.classList.toggle("in", !!U);
  if (!U) return;
  const [st, pr, vd] = await Promise.all([
    db.from("challenge_state").select("*").maybeSingle(),
    db.from("daily_progress").select("*"),
    db.from("videos").select("*").order("created_at", { ascending: true }),
  ]);
  const row = st.data || {};
  S = { day: row.day || 0, strikes: row.strikes || 0, lastDate: row.last_date || todayKey(), notice: row.notice || "",
    amTime: row.am_time || "07:00", pmTime: row.pm_time || "18:00", sessions: {}, videos: vd.data || [] };
  (pr.data || []).forEach((r) => (S.sessions[r.day_date] = { am: r.am, pm: r.pm, video: r.video,
    sam: r.sit_am || 0, spm: r.sit_pm || 0, svideo: r.sit_video || 0, credited: r.credited }));
  const err = st.error || pr.error || vd.error;
  dbErr(err ? "Could not load your data (" + err.message + "). Have you run schema.sql (and migration-situps.sql) in InsForge?" : "");
  reconcile(); renderProfile(); renderVideos();
  active = (T()[X().f.am] || 0) >= X().session ? "pm" : "am";
  render(); persist();
}

// A missed day is a strike. Two strikes restart the challenge; every 7 completed days clears a strike.
function reconcile() {
  const end = new Date(todayKey() + "T00:00:00");
  for (let d = new Date(S.lastDate + "T00:00:00"); d < end && S.day < DAYS; d.setDate(d.getDate() + 1)) {
    if (tot(S.sessions[ymd(d)]) >= DAILY) continue;
    S.strikes++;
    if (S.strikes >= MAX_STRIKES) { S.day = 0; S.strikes = 0; S.notice = "You missed two days, so the challenge restarted at day 1."; }
    else S.notice = "You missed a day. Miss one more and the challenge restarts.";
  }
  S.lastDate = todayKey();
}

// ---------- sound ----------
let ac;
function beep(freqs, len = 0.12) {
  ac = ac || new (window.AudioContext || window.webkitAudioContext)();
  freqs.forEach((f, i) => {
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * len * 1.3;
    o.frequency.value = f; o.connect(g); g.connect(ac.destination);
    g.gain.setValueAtTime(0.2, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.start(t); o.stop(t + len);
  });
}

// ---------- UI ----------
let active = "am";
const label = { am: "Morning", pm: "Evening" };
const rankFmt = (d) => new Date(d + "T00:00:00").toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
const dayTotals = () => Object.entries(S.sessions).map(([d, t]) => ({ d, n: xtot(t) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);

function render() {
  const t = T(), x = X(), f = x.f;
  renderToday(t);
  $("#summary").textContent = S.day >= DAYS ? "Challenge complete. Well done."
    : `Day ${S.day + 1} of ${DAYS}. Strikes: ${S.strikes} of ${MAX_STRIKES - 1} allowed.`;
  $("#grid").innerHTML = Array.from({ length: DAYS }, (_, i) =>
    `<div class="cell ${i < S.day ? "done" : i === S.day ? "now" : ""}" title="Day ${i + 1}">${i + 1}</div>`).join("");
  $("#notice").hidden = !S.notice; $("#notice").textContent = S.notice || "";
  $("#exTabs").innerHTML = Object.entries(EX).map(([k, v]) =>
    `<button class="tab" data-ex="${k}" aria-pressed="${k === ex}"><b>${v.name}</b>${xtot(t, k)} of ${v.daily} today</button>`).join("");
  $("#tabs").innerHTML = ["am", "pm"].map((id) => {
    const n = t[f[id]] || 0;
    return `<button class="tab ${n >= x.session ? "done" : ""}" data-id="${id}" aria-pressed="${id === active}"><b>${label[id]}</b>${n >= x.session ? "Done" : n + " of " + x.session}</button>`;
  }).join("");
  $("#count").firstChild.textContent = t[f[active]] || 0;
  $("#count").querySelector("small").textContent = "/ " + x.session;
}

function renderToday(t) {
  const xe = X(), me = xtot(t), all = dayTotals(), best = all[0], tk = todayKey();
  $("#todayLine").textContent = Object.entries(EX).map(([k, v]) => `${v.name} ${xtot(t, k)} of ${v.daily}`).join(", ") + " today";
  $("#todayBar").style.width = Math.min(100, (me / xe.daily) * 100) + "%";
  $("#challenge").textContent = !best ? `No ${xe.one} records yet. Today’s reps start your leaderboard.`
    : best.d === tk ? `Today is your ${xe.one} record at ${me}. Keep going to push it higher.`
    : `Your ${xe.one} record is ${best.n} on ${rankFmt(best.d)}. You need ${Math.max(1, best.n - me + 1)} more today to beat it.`;
  const rows = all.slice(0, 5), mine = all.findIndex((r) => r.d === tk);
  if (mine >= 5) rows.push(all[mine]);
  $("#rank").innerHTML = rows.map((r) => `<tr class="${r.d === tk ? "me" : ""}"><td>${all.indexOf(r) + 1}</td><td>${rankFmt(r.d)}${r.d === tk ? " (today)" : ""}</td><td>${r.n} ${xe.one}s</td></tr>`).join("");
}

// Account details are shown read-only on purpose.
function renderProfile() {
  const name = U.profile?.nickname || U.profile?.name || U.name || U.metadata?.name || "Not set";
  const joined = U.createdAt ? new Date(U.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : "Unknown";
  const rows = [["Name", name], ["Email", U.email], ["Signed in with", (U.providers || ["email"]).join(", ")], ["Email verified", U.emailVerified ? "Yes" : "No"], ["Member since", joined]];
  $("#prof").innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("");
  $("#who").textContent = name !== "Not set" ? name : U.email;
  $("#amTime").value = S.amTime; $("#pmTime").value = S.pmTime;
}

$("#tabs").addEventListener("click", (e) => {
  const b = e.target.closest(".tab"); if (!b) return;
  active = b.dataset.id; render();
});
$("#exTabs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-ex]"); if (!b || mode === "workout") return;
  if (running) stopCam();
  ex = b.dataset.ex; stateReset();
  active = (T()[X().f.am] || 0) >= X().session ? "pm" : "am";
  render();
});

function checkDay() {
  const t = T();
  if (tot(t) >= DAILY && !t.credited && S.day < DAYS) {
    t.credited = true; S.day++;
    if (S.day % 7 === 0 && S.strikes > 0) S.strikes--;
    S.notice = ""; return true;
  }
  return false;
}

function addRep() {
  if (mode === "workout") return workoutRep();
  const t = T(), k = X().f[active];
  if ((t[k] || 0) >= X().session) return;
  t[k] = (t[k] || 0) + 1;
  if (t[k] >= X().session) completeSession(); else beep([660], 0.06);
  save(); render();
}

function completeSession() {
  beep([660, 880, 1100]);
  stopCam("Session recorded. Nice work.");
  if (checkDay()) status(S.day >= DAYS ? "Challenge complete!" : "Day " + S.day + " is complete.");
  persist();
}

$("#plus").onclick = addRep;
$("#reset").onclick = () => { T()[X().f[active]] = 0; stateReset(); save(); render(); };
const status = (m) => { $("#status").textContent = m; $("#bs").textContent = m; };

$("#times").addEventListener("submit", (e) => {
  e.preventDefault();
  S.amTime = $("#amTime").value; S.pmTime = $("#pmTime").value;
  persist();
  $("#saved").textContent = "Saved.";
  setTimeout(() => ($("#saved").textContent = ""), 2500);
});

// ---------- video upload (InsForge storage) ----------
$("#upload").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = $("#vfile").files[0], title = $("#vtitle").value.trim(), reps = Number($("#vreps").value);
  const msg = (m) => ($("#upMsg").textContent = m);
  if (!f || !title || !reps) return;
  msg("Uploading… large videos can take a while.");
  const bucket = insforge.storage.from("videos");
  const key = `${U.id}/${Date.now()}-${f.name.replace(/[^\w.-]+/g, "_")}`;
  const up = await bucket.upload(key, f);
  if (up.error) return msg("Upload failed: " + up.error.message);
  const k = up.data?.key || key;
  const ins = await db.from("videos").insert({ user_id: U.id, title, storage_key: k, url: up.data?.url || bucket.getPublicUrl(k), reps, exercise: $("#vex").value }).select().single();
  if (ins.error) return msg("Saved the file but not its details: " + ins.error.message);
  S.videos.push(ins.data); renderVideos(); e.target.reset(); msg("Uploaded. It now appears in Follow-along workouts.");
});

// ---------- workout videos: camera opens on play, score on finish ----------
const vid = (id) => S.videos.find((v) => String(v.id) === String(id));
function renderVideos() {
  $("#videos").innerHTML = S.videos.map((v) =>
    `<article class="vcard"><video controls preload="metadata" playsinline data-id="${v.id}" src="${esc(v.url)}" title="${esc(v.title)}"></video>
      <div class="vmeta"><b>${esc(v.title)} <small style="font-weight:500;color:var(--muted)">${EX[v.exercise || "pushup"].name}</small></b>
      <label>Reps in video<input type="number" min="1" data-id="${v.id}" value="${v.reps || ""}"></label>
      <span>${v.best ? "Your best: " + v.best : ""}</span></div></article>`).join("");
  $("#videoTip").hidden = S.videos.length > 0;
}
const badge = () => ($("#bc").textContent = W.reps + (W.target ? " / " + W.target : ""));

function workoutRep() {
  W.reps++; { const k = EX[W.ex].f.video; T()[k] = (T()[k] || 0) + 1; } badge();
  if (checkDay()) { beep([660, 880, 1100]); status("Daily " + DAILY + " push-ups reached. Keep going."); } else beep([660], 0.06);
  save(); render();
}

async function onPlay(v) {
  const id = v.dataset.id, rec = vid(id);
  if (!W || W.id !== id || v.currentTime < 1) W = { id, title: rec?.title || "Workout", ex: rec?.exercise || "pushup", target: rec?.reps || 0, reps: 0, node: v };
  W.node = v; W.target = rec?.reps || 0;
  if (ex !== W.ex) { ex = W.ex; stateReset(); render(); }
  document.querySelectorAll("#videos video").forEach((o) => { if (o !== v) o.pause(); });
  mode = "workout"; document.body.classList.add("workout"); badge();
  if (!running) await startCam(); else { stateReset(); counting = true; }
}
function onPause(v) {
  if (!W || v !== W.node || v.ended) return;
  counting = false; status("Paused. Press play to continue.");
}
async function finishWorkout() {
  const w = W; W = null; mode = "session"; counting = false;
  document.body.classList.remove("workout");
  stopCam("Workout finished.");
  const rec = vid(w.id), prev = rec?.best || 0, newBest = w.reps > prev;
  if (rec && newBest) { rec.best = w.reps; db.from("videos").update({ best: w.reps }).eq("id", rec.id).then(() => {}); }
  checkDay(); render(); renderVideos(); persist();
  const pct = w.target ? Math.round((w.reps / w.target) * 100) : 0, all = dayTotals(), rank = all.findIndex((x) => x.d === todayKey()) + 1;
  $("#result").innerHTML = `<h2>${esc(w.title)}</h2>
    <div class="score"><div><div class="num">${w.reps}</div>You</div>${w.target ? `<div><div class="num">${w.target}</div>Video</div>` : ""}</div>
    <p>${w.target ? `${pct}% of the video. ${w.reps >= w.target ? "You matched or beat it." : w.target - w.reps + " short of the video."}`
      : "Enter how many reps the voice-over counts to get a score next time."}</p>
    ${newBest && w.reps ? `<p><b>New best for this video</b>${prev ? ` (was ${prev})` : ""}.</p>` : ""}
    <p>${w.reps} added to today. Today’s total is ${xtot(T(), w.ex)} ${EX[w.ex].one}s, ranked ${rank} of ${all.length} ${all.length === 1 ? "day" : "days"}.</p>
    <div class="row"><button class="b" id="closeRes">Close</button></div>`;
  $("#closeRes").onclick = () => $("#result").close();
  $("#result").showModal();
}
$("#videos").addEventListener("play", (e) => onPlay(e.target), true);
$("#videos").addEventListener("pause", (e) => onPause(e.target), true);
$("#videos").addEventListener("ended", (e) => W && e.target === W.node && finishWorkout(), true);
$("#videos").addEventListener("change", async (e) => {
  const i = e.target.closest("input[data-id]"); if (!i) return;
  const rec = vid(i.dataset.id); if (!rec) return;
  rec.reps = Number(i.value) || 0;
  if (W && W.id === i.dataset.id) { W.target = rec.reps; badge(); }
  const { error } = await db.from("videos").update({ reps: rec.reps }).eq("id", rec.id);
  if (error) dbErr("Could not save the rep count: " + error.message);
});

// ---------- camera + rep counting ----------
const video = $("#video"), canvas = $("#overlay"), ctx = canvas.getContext("2d");
let landmarker, stream, running = false, stage = "up", angles = [], lastT = -1, mode = "session", counting = false, W = null;

const angleAt = (a, b, c) => {
  const r = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x);
  const d = Math.abs((r * 180) / Math.PI);
  return d > 180 ? 360 - d : d;
};
const stateReset = () => { stage = ex === "situp" ? "lying" : "up"; angles = []; };

async function makeLandmarker(delegate) {
  const files = await FilesetResolver.forVisionTasks(WASM);
  return PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: "VIDEO", numPoses: 1 });
}

async function startCam() {
  if (mode === "session" && (T()[X().f[active]] || 0) >= X().session) return status("This session is already done.");
  try {
    status("Loading the pose model…");
    if (!landmarker) { try { landmarker = await makeLandmarker("GPU"); } catch { landmarker = await makeLandmarker("CPU"); } }
    stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 }, audio: false });
    video.srcObject = stream; await video.play();
    canvas.width = video.videoWidth; canvas.height = video.videoHeight;
    $("#hint").hidden = true; $("#start").hidden = true; $("#stop").hidden = false;
    stateReset(); running = true; counting = mode === "session" || !!(W && !W.node.paused);
    status("Get into position. Counting starts when your body is visible."); loop();
  } catch (err) {
    status("Could not start the camera: " + err.message + ". Allow camera access and use localhost or HTTPS.");
  }
}

function stopCam(msg) {
  running = false; counting = false;
  if (stream) stream.getTracks().forEach((t) => t.stop());
  video.srcObject = null; ctx.clearRect(0, 0, canvas.width, canvas.height);
  $("#hint").hidden = false; $("#start").hidden = false; $("#stop").hidden = true;
  status(msg || "Camera is off.");
}
$("#start").onclick = startCam;
$("#stop").onclick = () => stopCam();

function loop() {
  if (!running) return;
  if (video.currentTime !== lastT) { lastT = video.currentTime; frame(); }
  requestAnimationFrame(loop);
}

function drawPoints(pts) {
  ctx.strokeStyle = "#5EE6A8"; ctx.fillStyle = "#5EE6A8"; ctx.lineWidth = 4;
  ctx.beginPath();
  pts.forEach((p, i) => ctx[i ? "lineTo" : "moveTo"](p.x * canvas.width, p.y * canvas.height));
  ctx.stroke();
  pts.forEach((p) => { ctx.beginPath(); ctx.arc(p.x * canvas.width, p.y * canvas.height, 6, 0, 7); ctx.fill(); });
}

function frame() {
  if (!counting) { ctx.clearRect(0, 0, canvas.width, canvas.height); return; }
  const res = landmarker.detectForVideo(video, performance.now());
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const lm = res.landmarks[0];
  if (!lm) return status("I can’t see you. Move back so your whole body is in frame.");

  // Use whichever side faces the camera.
  const vis = (ids) => ids.reduce((s, i) => s + (lm[i].visibility || 0), 0) / ids.length;
  if ((mode === "workout" && W ? W.ex : ex) === "situp") return frameSitup(lm, vis);
  const L = [11, 13, 15, 23, 27], R = [12, 14, 16, 24, 28];
  const side = vis(L.slice(0, 3)) >= vis(R.slice(0, 3)) ? L : R;
  const [sh, el, wr, hip, ank] = side.map((i) => lm[i]);
  drawPoints([sh, el, wr]);
  [hip, ank].forEach((p) => { ctx.beginPath(); ctx.arc(p.x * canvas.width, p.y * canvas.height, 6, 0, 7); ctx.fill(); });

  if (vis(side.slice(0, 3)) < 0.5) return status("Turn so your arm faces the camera.");
  if ((ank.visibility || 0) > 0.4 && angleAt(sh, hip, ank) < 140) return status("Keep your body in a straight line.");

  if (stage !== "up" && stage !== "down") stage = "up";
  angles.push(angleAt(sh, el, wr)); if (angles.length > 5) angles.shift();
  const elbow = angles.reduce((a, b) => a + b) / angles.length;

  if (stage === "up" && elbow < DOWN) { stage = "down"; status("Down… push up."); }
  else if (stage === "down" && elbow > UP) { stage = "up"; status("Good rep."); addRep(); }
  else if (stage === "up") status("Ready. Lower yourself.");
}

// Sit-ups: film from the side while lying on your back, knees bent. Counts when you sit up and lie back down.
function frameSitup(lm, vis) {
  const L = [11, 23, 25], R = [12, 24, 26];
  const side = vis(L) >= vis(R) ? L : R;
  const [sh, hip, kn] = side.map((i) => lm[i]);
  drawPoints([sh, hip, kn]);
  if (vis(side) < 0.5) return status("Turn your side to the camera and keep your whole body in frame.");
  if (stage !== "lying" && stage !== "sitting") stage = "lying";
  angles.push(angleAt(sh, hip, kn)); if (angles.length > 5) angles.shift();
  const a = angles.reduce((p, q) => p + q) / angles.length;
  if (stage === "lying" && a < SIT_UP) { stage = "sitting"; status("Up… now lower back down."); }
  else if (stage === "sitting" && a > SIT_DOWN) { stage = "lying"; status("Good rep."); addRep(); }
  else if (stage === "lying") status("Ready. Sit up.");
}

// ---------- start ----------
if (!cfg.url || !cfg.anonKey) authMsg("Add PUBLIC_INSFORGE_URL and PUBLIC_INSFORGE_ANON_KEY to your .env file and restart the server.");
setMode("in");
await boot();
