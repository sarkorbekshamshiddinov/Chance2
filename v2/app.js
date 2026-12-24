"use strict";
/* Chance Version 2 — connected core.
   Real Supabase auth/profiles/swipe/likes/matches/chat.
   Real Groups (supabase-004) + Places minimum. Voice = later stage.
   Publishable key only — never a service_role key in frontend. */
const SUPABASE_URL = "https://denkrcmpwsleqvxkqoog.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_ZEkjRRrTvWLKOlVNOfDHlA_PfHOL8nh";
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

const INTERESTS = ["Football","Running","Gym","Cycling","Hiking","Swimming","Coffee","Cooking","Baking","Tea","Street food","Cinema","Books","Live music","Photography","Art","Travel","Languages","Animals","Nature","Games","Making things"];
const INTENTIONS = ["Something real","Dates","New people","Chat first"];
const GENDERS = ["Man","Woman","Other"];
const LOOKING = ["Men","Women","Others"];
const PLACES = [
  ["Łazienki Park","Walk","Śródmieście","Quiet"],["Coffee Karma","Coffee","Śródmieście","Cozy"],
  ["Hala Koszyki","Food","Śródmieście","Lively"],["Big Book Cafe","Book cafe","Mokotów","Quiet"],
  ["Kinoteka","Cinema","Śródmieście","First date"],["BUW Library","Library","Powiśle","Quiet"],
  ["Copernicus Science Centre","Activity","Powiśle","Fun"],["BUW Roof Garden","Gardens","Powiśle","Sunset"],
  ["Ogród Saski","Gardens","Śródmieście","Walk"],["National Museum","Culture","Śródmieście","Rainy day"],
  ["Wedel Chocolate Lounge","Dessert","Śródmieście","Romantic"],["Bar Studio","Drinks","Śródmieście","Lively"],
  ["POLIN Museum","Culture","Muranów","Rainy day"],["Palace of Culture Terrace","Walk","Śródmieście","Sunset"],
  ["Vistula Boulevards","Walk","Powiśle","Sunset"],["Elektrownia Powiśle","Food","Powiśle","Fun"],
  ["Skaryszewski Park","Walk","Praga","Quiet"],["Mokotów Field","Walk","Mokotów","Active"],
  ["Arena Futbolu","Football","Wola","Active"],["Catharsis Gaming","Computer gaming","Śródmieście","Fun"],
  ["Złote Tarasy","Shopping","Śródmieście","Rainy day"],["Westfield Mokotów","Shopping","Mokotów","Rainy day"],
  ["Westfield Arkadia","Shopping","Wola","Rainy day"],["Fabryka Norblina","Food","Wola","Lively"],
].map(([name,kind,area,vibe]) => ({ name, kind, area, vibe }));
const placePhoto = name => (window.CHANCE_PLACE_PHOTOS || {})[name] || "";

const EXAMPLE_GROUPS = [
  ["Sunday football","Football","Mokotów","Sun 11:00","Open"],
  ["Coffee & photos","Coffee","Śródmieście","Sat 12:00","Open"],
  ["Book club Warsaw","Books","Mokotów","Thu 18:30","Private"],
  ["Cinema people","Cinema","Śródmieście","Fri 19:00","Open"],
  ["Morning run","Running","Powiśle","Sat 09:00","Open"],
  ["Board games night","Games","Wola","Wed 18:00","Private"],
].map(([name,kind,area,when,privacy]) => ({ name, kind, area, when, privacy }));
const $ = (s, r=document) => r.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const initials = name => (String(name||"?").trim()[0] || "?").toUpperCase();
const ageFromDob = dob => {
  if (!dob) return null;
  const d = new Date(dob + "T00:00:00"), now = new Date();
  let a = now.getFullYear() - d.getFullYear();
  if (now < new Date(now.getFullYear(), d.getMonth(), d.getDate())) a--;
  return a;
};
let toastTimer = null;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
}
const LOGO = `<svg viewBox="0 0 100 100" fill="none" aria-hidden="true"><path d="M50 87 C39 78 12 59 12 37 C12 19 25 10 39 15 C45 17 49 22 50 28 C55 15 70 10 82 19 C99 33 86 58 50 87Z" stroke="currentColor" stroke-width="5" stroke-linejoin="round"/><path d="M50 50 C42 38 28 36 28 50 C28 64 42 62 50 50 C58 38 72 36 72 50 C72 64 58 62 50 50Z" stroke="#C4664F" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const logo = (small=false) => `<span class="logo${small?" small":""}">${LOGO}<span>chance<span class="dot">.</span></span></span>`;

const state = {
  view: "boot",            // welcome|login|signup|forgot|check-email|recovery|register|app|chat|settings|edit
  user: null, profile: null, migrationMissing: false, loadError: "",
  tab: "home",             // home|groups|matches
  groupsTab: "explore",    // explore|mine|places
  groups: [], groupsLoading: false, groupsSetupMissing: false, groupsError: "",
  groupDate: "all", groupQuery: "", joinRequests: [],
  groupChat: null, groupMessages: [], groupMembers: [], groupChannel: null,
  blockedIds: new Set(),
  matchesTab: "chats",     // chats|likes
  deck: [], deckIdx: 0, photoIdx: 0, deckLoading: false, deckError: "",
  matches: [], likes: [], likesLoading: false,
  chat: null, messages: [], channel: null,
  filters: (() => { try { const f = JSON.parse(localStorage.getItem("chanceV2Filters2") || "null");
    if (f) return { ageMin: f.ageMin||18, ageMax: Math.min(f.ageMax||60, 99), verified: !!f.verified, interests: f.interests||[] }; } catch {}
    return { ageMin: 18, ageMax: 60, verified: false, interests: [] }; })(),
  reg: null, crop: null, placeQuery: "",
};
function applyTheme() {
  const t = localStorage.getItem("chanceV2Theme") || "light";
  document.documentElement.dataset.theme = t === "light" ? "" : t;
}
applyTheme();

function profileComplete(p) {
  if (!p) return false;
  if (state.migrationMissing) return !!(p.first_name && p.age && p.location);
  return !!(p.first_name && p.age && p.gender && (p.looking_for||[]).length &&
            p.location && p.intention && (p.interests||[]).length && p.avatar_url);
}
const PROFILE_COLS = "id,first_name,age,location,avatar_url,bio,interests,is_visible,date_of_birth,gender,looking_for,intention,verified,studies_work";
const PROFILE_COLS_OLD = "id,first_name,age,location,avatar_url,bio,interests,is_visible";
async function loadProfile() {
  let { data, error } = await sb.from("profiles").select(PROFILE_COLS).eq("id", state.user.id).maybeSingle();
  if (error && /column|schema cache/i.test(error.message || "")) {
    state.migrationMissing = true;
    ({ data, error } = await sb.from("profiles").select(PROFILE_COLS_OLD).eq("id", state.user.id).maybeSingle());
  }
  if (error) throw error;
  state.profile = data || { id: state.user.id };
  return state.profile;
}
function interestsOf(p) {
  const v = p?.interests;
  if (Array.isArray(v)) return v;
  if (typeof v === "string") { try { return JSON.parse(v); } catch { return []; } }
  return [];
}
function photosOf(p) {
  const list = Array.isArray(p?.photos) ? p.photos.filter(Boolean) : [];
  if (!list.length && p?.avatar_url) list.push(p.avatar_url);
  return list;
}
function thumb(p, cls="thumb") {
  const url = photosOf(p)[0];
  return `<span class="${cls}">${url ? `<img src="${esc(url)}" alt="" onerror="this.remove()">` : esc(initials(p?.first_name))}</span>`;
}

/* ---------------- boot / auth state ---------------- */
let booted = false;
async function onSession(session, event) {
  state.user = session?.user || null;
  if (event === "PASSWORD_RECOVERY" || /type=recovery/.test(location.hash)) {
    state.view = "recovery"; render(); return;
  }
  if (!state.user) {
    if (!["login","signup","forgot","check-email"].includes(state.view)) state.view = "welcome";
    render(); return;
  }
  try {
    await loadProfile();
    if (!profileComplete(state.profile)) { startRegistration(); }
    else if (!["app","chat","settings","edit"].includes(state.view)) { state.view = "app"; }
  } catch (e) {
    state.loadError = e.message || "Could not load your profile.";
    state.view = "app";
  }
  render();
  if (state.view === "app") { loadDeck(); loadMatches(); loadLikes(); loadGroups(); }
}
sb.auth.onAuthStateChange((event, session) => { if (booted) onSession(session, event); });
(async () => {
  $("#boot-logo").innerHTML = logo();
  const { data } = await sb.auth.getSession();
  booted = true;
  onSession(data.session, "INITIAL");
})();

/* ---------------- signed-out views ---------------- */
function viewWelcome() {
  return `<main class="welcome">
    <div>${logo()}</div>
    <div class="hero"><h1>Where connections become <em>endless.</em></h1></div>
    <button class="btn primary" data-act="go-signup">Get Started</button>
    <div style="height:12px"></div>
    <button class="btn ghost" data-act="go-login">I Already Have an Account</button>
    <p class="note" style="margin-top:16px">18+ only · Your exact location is never shown</p>
  </main>`;
}
function authShell(title, inner) {
  return `<main class="auth"><button class="back" data-act="go-welcome">← Back</button>
    <div>${logo(true)}</div><h2>${title}</h2>${inner}</main>`;
}
function viewLogin() {
  return authShell("Welcome back", `
    <label class="field">Email<input id="f-email" type="email" autocomplete="email" placeholder="you@example.com"></label>
    <label class="field">Password<input id="f-pass" type="password" autocomplete="current-password" placeholder="Your password"></label>
    <p class="error" id="f-error"></p>
    <button class="btn primary" data-act="login">Log in</button>
    <button class="link" data-act="go-forgot">Forgot password?</button>
    <p class="note">New here? <button class="link" data-act="go-signup">Create account</button></p>`);
}
function viewSignup() {
  return authShell("Create account", `
    <label class="field">First name<input id="f-name" type="text" autocomplete="given-name" maxlength="40" placeholder="Your first name"></label>
    <label class="field">Email<input id="f-email" type="email" autocomplete="email" placeholder="you@example.com"></label>
    <label class="field">Password<input id="f-pass" type="password" autocomplete="new-password" placeholder="At least 8 characters"></label>
    <p class="error" id="f-error"></p>
    <button class="btn primary" data-act="signup">Create account</button>
    <p class="note">Already have an account? <button class="link" data-act="go-login">Log in</button></p>`);
}
function viewForgot() {
  return authShell("Reset password", `
    <label class="field">Email<input id="f-email" type="email" autocomplete="email" placeholder="you@example.com"></label>
    <p class="error" id="f-error"></p><p class="note" id="f-ok"></p>
    <button class="btn primary" data-act="forgot">Send reset link</button>`);
}
function viewCheckEmail() {
  return authShell("Check your email", `
    <p>We sent a confirmation link to <b>${esc(state.pendingEmail || "your email")}</b>.
    Open it, then come back and log in.</p>
    <button class="btn primary" data-act="go-login">Go to log in</button>`);
}
function viewRecovery() {
  return authShell("New password", `
    <label class="field">New password<input id="f-pass" type="password" autocomplete="new-password" placeholder="At least 8 characters"></label>
    <p class="error" id="f-error"></p>
    <button class="btn primary" data-act="recovery-save">Save new password</button>`);
}
const redirectUrl = () => location.origin + location.pathname;
async function doSignup(btn) {
  const name = $("#f-name").value.trim(), email = $("#f-email").value.trim(), pass = $("#f-pass").value;
  const err = $("#f-error");
  if (!name) return err.textContent = "Write your first name.";
  if (!/^\S+@\S+\.\S+$/.test(email)) return err.textContent = "Write a real email.";
  if (pass.length < 8) return err.textContent = "Password needs at least 8 characters.";
  btn.disabled = true;
  const { data, error } = await sb.auth.signUp({
    email, password: pass,
    options: { data: { first_name: name }, emailRedirectTo: redirectUrl() },
  });
  btn.disabled = false;
  if (error) return err.textContent = error.message;
  if (!data.session) { state.pendingEmail = email; state.view = "check-email"; render(); }
  // With a session, onAuthStateChange moves to registration.
}
async function doLogin(btn) {
  const email = $("#f-email").value.trim(), pass = $("#f-pass").value, err = $("#f-error");
  if (!email || !pass) return err.textContent = "Write email and password.";
  btn.disabled = true;
  const { error } = await sb.auth.signInWithPassword({ email, password: pass });
  btn.disabled = false;
  if (error) err.textContent = /confirm/i.test(error.message)
    ? "Confirm your email first — check your inbox for the link." : error.message;
}
async function doForgot(btn) {
  const email = $("#f-email").value.trim(), err = $("#f-error");
  if (!/^\S+@\S+\.\S+$/.test(email)) return err.textContent = "Write a real email.";
  btn.disabled = true;
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: redirectUrl() });
  btn.disabled = false;
  if (error) err.textContent = error.message;
  else $("#f-ok").textContent = "Reset link sent. Check your email.";
}

/* ---------------- registration: 3 chapters ---------------- */
function startRegistration() {
  const p = state.profile || {};
  state.reg = {
    chapter: 1,
    first_name: p.first_name || state.user?.user_metadata?.first_name || "",
    date_of_birth: p.date_of_birth || "",
    gender: p.gender || "", looking_for: [...(p.looking_for || [])],
    location: p.location || "", intention: p.intention || "",
    interests: interestsOf(p), photoFile: null, photoUrl: p.avatar_url || "",
  };
  state.crop = null;
  state.view = "register";
}
function chipRow(name, options, selected, multi=false) {
  const sel = multi ? selected : [selected];
  return `<div class="chips">${options.map(o =>
    `<button type="button" class="chip${sel.includes(o) ? " on" : ""}" data-chip="${name}" data-value="${esc(o)}" data-multi="${multi}">${esc(o)}</button>`).join("")}</div>`;
}
function viewRegister() {
  const r = state.reg, names = ["Basics","Looking for","Interests"];
  let body = "";
  if (r.chapter === 1) {
    body = `
      <label class="field">Your name<input id="r-name" maxlength="40" value="${esc(r.first_name)}" placeholder="First name"></label>
      <label class="field">Date of birth<input id="r-dob" type="date" value="${esc(r.date_of_birth)}" max="${new Date(Date.now()-18*365.25*864e5).toISOString().slice(0,10)}"></label>
      ${r.date_of_birth ? `<p class="note" style="text-align:left">Age ${ageFromDob(r.date_of_birth)}</p>` : ""}
      <div class="group-label">I am</div>${chipRow("gender", GENDERS, r.gender)}
      <div class="group-label">Looking for</div>${chipRow("looking_for", LOOKING, r.looking_for, true)}
      <label class="field">City<input id="r-city" maxlength="80" value="${esc(r.location)}" placeholder="Warsaw"></label>
      <div class="group-label">Your photo</div>
      ${cropHtml(r.photoUrl)}
      <input id="r-photo" type="file" accept="image/jpeg,image/png,image/webp" hidden>`;
  } else if (r.chapter === 2) {
    body = `<div class="group-label">What are you looking for?</div>
      ${chipRow("intention", INTENTIONS, r.intention)}
      <label class="field">About you <span style="color:var(--muted);font-weight:600">(optional)</span>
        <textarea id="r-bio" maxlength="500" placeholder="A few honest words">${esc(state.profile?.bio || "")}</textarea></label>
      <label class="field">Studies or work <span style="color:var(--muted);font-weight:600">(optional)</span>
        <input id="r-work" maxlength="120" value="${esc(state.profile?.studies_work || "")}" placeholder="I study design"></label>`;
  } else {
    body = `<div class="group-label">Pick your interests</div>
      ${chipRow("interests", INTERESTS, r.interests, true)}`;
  }
  return `<main class="reg">
    <div>${logo(true)}</div>
    <div class="chapters">${names.map((n,i) => `<span class="${r.chapter===i+1?"on":""}">${n}</span>`).join("")}</div>
    <h2>${names[r.chapter-1]}</h2>
    ${state.migrationMissing ? `<div class="setup-banner" style="margin:0">Setup needed: run supabase-003-v2-fields.sql in Supabase, then finish registration.</div>` : ""}
    ${body}
    <p class="error" id="r-error"></p>
    <div class="reg-foot">
      ${r.chapter > 1 ? `<button class="btn ghost" data-act="reg-back">Back</button>` : ""}
      <button class="btn primary" data-act="reg-next">${r.chapter === 3 ? "Create profile" : "Continue"}</button>
    </div></main>`;
}
function readRegFields() {
  const r = state.reg;
  if ($("#r-name")) r.first_name = ($("#r-name").value || "").trim();
  if ($("#r-dob")) r.date_of_birth = $("#r-dob").value || "";
  if ($("#r-city")) r.location = ($("#r-city").value || "").trim();
  if ($("#r-bio")) r.bio = ($("#r-bio").value || "").trim();
  if ($("#r-work")) r.studies_work = ($("#r-work").value || "").trim();
}
function validateChapter() {
  const r = state.reg; readRegFields();
  if (r.chapter === 1) {
    if (!r.first_name) return "Write your name.";
    const age = ageFromDob(r.date_of_birth);
    if (!r.date_of_birth || age === null) return "Pick your date of birth.";
    if (age < 18) return "Chance is 18+ only.";
    if (age > 100) return "Check your date of birth.";
    if (!r.gender) return "Choose: I am Man, Woman or Other.";
    if (!r.looking_for.length) return "Choose who you are looking for.";
    if (!r.location) return "Write your city.";
    if (!r.photoFile && !r.photoUrl) return "Add one photo of you.";
  }
  if (r.chapter === 2 && !r.intention) return "Choose what you are looking for.";
  if (r.chapter === 3 && !r.interests.length) return "Pick at least one interest.";
  return "";
}

/* Photo crop: drag + zoom, exact Swipe shape (3:4), no guide lines. */
function cropHtml(existingUrl) {
  if (state.crop) {
    const c = state.crop;
    return `<div class="crop-wrap" id="crop-wrap">
        <img id="crop-img" src="${c.url}" alt="" draggable="false"
          style="width:${100*c.zoom}%;transform:translate(-50%,-50%) translate(${c.x}px,${c.y}px)">
      </div>
      <input id="crop-zoom" type="range" min="1" max="3" step="0.01" value="${c.zoom}" aria-label="Zoom photo">
      <button class="btn ghost" data-act="photo-choose">Choose another photo</button>`;
  }
  if (existingUrl) {
    return `<button type="button" class="photo-pick" data-act="photo-choose">
      <img src="${esc(existingUrl)}" alt="" onerror="this.remove()"></button>
      <button class="btn ghost" data-act="photo-choose">Change photo</button>`;
  }
  return `<button type="button" class="photo-pick" data-act="photo-choose">
    <span style="font-size:34px">＋</span><span>Add your photo</span></button>`;
}
function bindCrop() {
  const file = $("#r-photo"), zoom = $("#crop-zoom"), wrap = $("#crop-wrap");
  if (file) file.onchange = () => {
    const f = file.files[0]; if (!f) return;
    if (f.size > 8*1024*1024) return toast("Photo must be 8 MB or smaller.");
    if (state.reg) state.reg.photoFile = f;
    state.crop = { file: f, url: URL.createObjectURL(f), zoom: 1, x: 0, y: 0 };
    render();
  };
  if (zoom) zoom.oninput = () => {
    state.crop.zoom = Number(zoom.value);
    const img = $("#crop-img");
    img.style.width = (100*state.crop.zoom) + "%";
  };
  if (wrap) {
    let drag = null;
    wrap.onpointerdown = e => { drag = { x: e.clientX - state.crop.x, y: e.clientY - state.crop.y }; wrap.setPointerCapture(e.pointerId); };
    wrap.onpointermove = e => {
      if (!drag) return;
      state.crop.x = e.clientX - drag.x; state.crop.y = e.clientY - drag.y;
      $("#crop-img").style.transform = `translate(-50%,-50%) translate(${state.crop.x}px,${state.crop.y}px)`;
    };
    wrap.onpointerup = wrap.onpointercancel = () => { drag = null; };
  }
}
async function croppedBlob() {
  const c = state.crop; if (!c) return null;
  const img = await new Promise((res, rej) => {
    const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = c.url;
  });
  const W = 900, H = 1200, wrap = $("#crop-wrap");
  const wrapW = wrap ? wrap.clientWidth : 300, wrapH = wrap ? wrap.clientHeight : 400;
  // Displayed image width = wrapW * zoom; height keeps aspect.
  const dispW = wrapW * c.zoom, dispH = dispW * img.naturalHeight / img.naturalWidth;
  const scale = img.naturalWidth / dispW;
  const sx = Math.max(0, (dispW/2 - wrapW/2 - c.x) * scale);
  const sy = Math.max(0, (dispH/2 - wrapH/2 - c.y) * scale);
  const sw = Math.min(img.naturalWidth - sx, wrapW * scale);
  const sh = Math.min(img.naturalHeight - sy, wrapH * scale);
  const canvas = document.createElement("canvas"); canvas.width = W; canvas.height = H;
  canvas.getContext("2d").drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
  return new Promise(res => canvas.toBlob(res, "image/jpeg", 0.88));
}
async function uploadPhoto() {
  const blob = await croppedBlob();
  if (!blob) return state.reg?.photoUrl || state.profile?.avatar_url || "";
  const path = `${state.user.id}/${crypto.randomUUID()}.jpg`;
  const { error } = await sb.storage.from("profile-photos")
    .upload(path, blob, { contentType: "image/jpeg", upsert: false });
  if (error) throw error;
  const { data } = sb.storage.from("profile-photos").getPublicUrl(path);
  const { error: rowErr } = await sb.from("profile_photos").insert({
    user_id: state.user.id, storage_path: path, url: data.publicUrl,
    position: 0, is_primary: true,
  });
  if (rowErr) throw rowErr;
  return data.publicUrl;
}
async function finishRegistration(btn) {
  const r = state.reg, err = $("#r-error");
  btn.disabled = true; btn.textContent = "Saving…";
  try {
    const avatar = await uploadPhoto();
    const fields = {
      id: state.user.id, first_name: r.first_name, age: ageFromDob(r.date_of_birth),
      date_of_birth: r.date_of_birth, gender: r.gender, looking_for: r.looking_for,
      location: r.location, intention: r.intention, interests: r.interests,
      bio: r.bio || null, studies_work: r.studies_work || null,
      avatar_url: avatar, is_visible: true, last_active_at: new Date().toISOString(),
    };
    const { error } = await sb.from("profiles").upsert(fields, { onConflict: "id" });
    if (error) {
      if (/column|schema cache/i.test(error.message || "")) {
        state.migrationMissing = true;
        throw new Error("Setup needed: run supabase-003-v2-fields.sql in Supabase SQL Editor, then tap Create profile again.");
      }
      throw error;
    }
    state.crop = null;
    await loadProfile();
    state.view = "app"; state.tab = "home"; render();
    loadDeck(); loadMatches(); loadLikes();
  } catch (e) {
    err.textContent = e.message || "Could not save. Try again.";
    btn.disabled = false; btn.textContent = "Create profile";
  }
}

/* ---------------- app frame ---------------- */
function bottomBar() {
  const item = (tab, icon, label, dot=false) =>
    `<button data-act="tab" data-tab="${tab}" class="${state.tab===tab?"on":""}">
       <span class="ic">${icon}</span>${label}${dot?'<span class="badge-dot"></span>':""}</button>`;
  return `<nav class="bottombar">${item("home","♡","Home")}${item("groups","◎","Groups")}${item("matches","✉","Matches", state.likes.length>0)}</nav>`;
}
function setupBanner() {
  return state.migrationMissing
    ? `<div class="setup-banner">Setup needed: run <b>supabase-003-v2-fields.sql</b> in Supabase SQL Editor for looking-for feed, Likes and text-with-like.</div>` : "";
}
function viewApp() {
  if (state.loadError) return `<main class="screen"><div class="empty" style="padding-top:30dvh">
    <div class="big">Something broke</div><p class="note">${esc(state.loadError)}</p>
    <button class="btn primary small" data-act="retry">Try again</button></div></main>`;
  if (state.tab === "home") return viewSwipe() + bottomBar();
  if (state.tab === "groups") return viewGroups() + bottomBar();
  return viewMatches() + bottomBar();
}

/* ---------------- Swipe ---------------- */
async function loadDeck() {
  if (!state.user || state.deckLoading) return;
  state.deckLoading = true; state.deckError = "";
  if (state.tab === "home" && state.view === "app") render();
  try {
    let data, error;
    if (!state.migrationMissing) {
      ({ data, error } = await sb.rpc("get_discover_profiles_v2", {
        p_limit: 30, p_age_min: state.filters.ageMin, p_age_max: state.filters.ageMax,
        p_verified_only: state.filters.verified, p_interests: state.filters.interests,
      }));
      if (error && /function|schema cache/i.test(error.message || "")) state.migrationMissing = true;
    }
    if (state.migrationMissing) {
      ({ data, error } = await sb.rpc("get_discover_profiles", { p_limit: 30 }));
      if (!error) data = (data || []).filter(p =>
        p.age >= state.filters.ageMin && p.age <= state.filters.ageMax &&
        (!state.filters.interests.length || state.filters.interests.some(i => interestsOf(p).includes(i))));
    }
    if (error) throw error;
    state.deck = data || []; state.deckIdx = 0; state.photoIdx = 0;
  } catch (e) {
    state.deckError = e.message || "Could not load people.";
  }
  state.deckLoading = false;
  if (state.view === "app" && state.tab === "home") render();
}
function viewSwipe() {
  const p = state.deck[state.deckIdx];
  const top = `<div class="swipe-top">
      <span class="swipe-city">${esc(state.profile?.location || "")}</span>
      <span class="swipe-right">
        <button class="glass-btn" data-act="open-filters">Filters</button>
        <button class="avatar-btn" data-act="open-settings" aria-label="Settings">${thumb(state.profile,"") || esc(initials(state.profile?.first_name))}</button>
      </span></div>`;
  if (state.deckLoading) return `<main class="swipe-wrap swipe-empty-wrap">${top}
    <div class="swipe-empty"><div class="spinner"></div><div class="big">Finding people…</div></div></main>`;
  if (state.deckError) return `<main class="swipe-wrap swipe-empty-wrap">${top}
    <div class="swipe-empty"><div class="big">Could not load</div><p class="note">${esc(state.deckError)}</p>
    <button class="btn primary small" data-act="retry-deck">Try again</button></div></main>`;
  if (!p) return `<main class="swipe-wrap swipe-empty-wrap">${setupBanner()}${top}
    <div class="swipe-empty"><div class="big">No more people right now</div>
    <p class="note">You may have seen everyone nearby, or they already matched with you. New people join every day.</p>
    <div class="empty-actions">
      <button class="btn primary small" data-act="go-likes">Check Likes</button>
      <button class="btn ghost small" data-act="tab" data-tab="groups">Groups</button>
      <button class="btn ghost small" data-act="retry-deck">Refresh</button>
    </div></div></main>`;
  const photos = photosOf(p);
  const url = photos[Math.min(state.photoIdx, photos.length - 1)];
  return `<main class="swipe-wrap">
    <div class="swipe-photo" id="swipe-photo">
      ${url ? `<img src="${esc(url)}" alt="" onerror="this.parentNode.innerHTML='<div class=swipe-initials>${esc(initials(p.first_name))}</div>'">`
            : `<div class="swipe-initials">${esc(initials(p.first_name))}</div>`}
    </div>
    <div class="swipe-shade"></div>${top}
    <div class="swipe-info">
      <button class="swipe-name" data-act="open-profile">${esc(p.first_name)}, ${esc(p.age)}
        ${p.verified ? `<span class="verified" title="Verified photo">✓</span>` : ""}<span aria-hidden="true">›</span></button>
      <div class="swipe-sub">${esc(p.location || "")}${p.intention ? " · " + esc(p.intention) : ""}</div>
      ${photos.length > 1 ? `<div class="dots">${photos.map((_,i)=>`<i class="${i===state.photoIdx?"on":""}"></i>`).join("")}</div>` : ""}
    </div>
    <div class="swipe-actions">
      <button class="act-pass" data-act="pass">Pass</button>
      <button class="act-text" data-act="text-like">Text</button>
      <button class="act-like" data-act="like">Like</button>
    </div></main>`;
}
async function swipe(isLike, likeMessage = null) {
  const p = state.deck[state.deckIdx]; if (!p) return;
  const row = { liker_id: state.user.id, liked_id: p.id, is_like: isLike };
  if (likeMessage && !state.migrationMissing) row.like_message = likeMessage;
  let { error } = await sb.from("user_likes").upsert(row, { onConflict: "liker_id,liked_id" });
  if (error && row.like_message && /like_message|column/i.test(error.message || "")) {
    delete row.like_message;
    ({ error } = await sb.from("user_likes").upsert(row, { onConflict: "liker_id,liked_id" }));
    if (!error) toast("Text needs the setup SQL — like sent without text.");
  }
  if (error) { toast(error.message || "Could not save. Try again."); return; }
  state.deckIdx++; state.photoIdx = 0;
  if (state.deckIdx >= state.deck.length) loadDeck(); else render();
  if (isLike) checkMatch(p);
}
async function checkMatch(p) {
  const [a, b] = [state.user.id, p.id].sort();
  const { data } = await sb.from("matches").select("id")
    .eq("user_a", a).eq("user_b", b).maybeSingle();
  if (data) { toast(`You matched with ${p.first_name}`); loadMatches(); }
}

/* ---------------- Groups (real, supabase-004) + Places ---------------- */
const groupEnded = g => !!(g.ends_at && new Date(g.ends_at) <= new Date());
const groupWhen = g => new Date(g.event_at).toLocaleString([], {
  weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const hiddenGroups = () => {
  try { return new Set(JSON.parse(localStorage.getItem("chanceV2HiddenGroups") || "[]")); }
  catch { return new Set(); }
};
async function loadGroups() {
  if (!state.user || state.groupsLoading) return;
  state.groupsLoading = true;
  const { data, error } = await sb.rpc("get_groups");
  state.groupsLoading = false;
  if (error) {
    if (/function|schema cache|does not exist/i.test(error.message || "")) {
      state.groupsSetupMissing = true; state.groups = [];
    } else state.groupsError = error.message || "Could not load groups.";
  } else {
    state.groupsSetupMissing = false; state.groupsError = "";
    state.groups = data || [];
    await loadJoinRequests();
  }
  if (state.view === "app" && state.tab === "groups") render();
}
async function loadJoinRequests() {
  const adminIds = state.groups
    .filter(g => g.my_role === "admin" && g.my_status === "joined").map(g => g.id);
  if (!adminIds.length) { state.joinRequests = []; return; }
  const { data: reqs } = await sb.from("group_members")
    .select("group_id,user_id,joined_at")
    .in("group_id", adminIds).eq("status", "requested")
    .order("joined_at", { ascending: true });
  if (!reqs?.length) { state.joinRequests = []; return; }
  const cols = state.migrationMissing ? PROFILE_COLS_OLD : PROFILE_COLS;
  const { data: people } = await sb.from("profiles").select(cols)
    .in("id", reqs.map(r => r.user_id));
  const byId = Object.fromEntries((people || []).map(x => [x.id, x]));
  const gById = Object.fromEntries(state.groups.map(g => [g.id, g]));
  state.joinRequests = reqs.filter(r => byId[r.user_id]).map(r => ({
    group: gById[r.group_id], person: byId[r.user_id],
  }));
}
function groupsSetupBanner() {
  return state.groupsSetupMissing
    ? `<div class="setup-banner">Setup needed: run <b>supabase-004-groups.sql</b> in Supabase SQL Editor for real groups. Examples below until then.</div>` : "";
}
function datePanel() {
  const days = [["all","All dates"],["today","Today"],["tomorrow","Tomorrow"]];
  for (let i = 2; i < 7; i++) {
    const d = new Date(); d.setDate(d.getDate() + i);
    days.push([d.toDateString(), d.toLocaleDateString([], { weekday: "short", day: "numeric" })]);
  }
  return `<div class="date-panel">${days.map(([v,label]) =>
    `<button class="chip${state.groupDate===v?" on":""}" data-act="group-date" data-value="${esc(v)}">${label}</button>`).join("")}</div>`;
}
function groupDateMatch(g) {
  if (state.groupDate === "all") return true;
  const d = new Date(g.event_at), now = new Date();
  if (state.groupDate === "today") return d.toDateString() === now.toDateString();
  if (state.groupDate === "tomorrow") {
    const t = new Date(now); t.setDate(t.getDate() + 1);
    return d.toDateString() === t.toDateString();
  }
  return d.toDateString() === state.groupDate;
}
function groupCard(g) {
  const ended = groupEnded(g);
  const left = ended ? "Ended"
    : g.my_status === "joined" ? (g.my_role === "admin" ? "You are admin" : "Joined")
    : g.my_status === "requested" ? "Requested"
    : g.places_left <= 0 ? "Full"
    : g.places_left === 1 ? "1 place left" : `${g.places_left} places left`;
  return `<div class="card group-card" role="button" tabindex="0"
      data-act="group-open" data-id="${g.id}" aria-label="${esc(g.name)}">
    <span class="group-ic">${esc(initials(g.name))}</span>
    <span class="group-main"><b>${esc(g.name)}</b>
      <span class="row-sub">${esc(g.purpose)} · ${esc(g.area)}</span>
      <span class="row-sub">${groupWhen(g)} · ${g.visibility === "open" ? "Open" : "Private"}</span>
      <span class="tag${ended || left === "Full" ? " tag-dim" : ""}">${left}</span></span>
    <button class="icon-btn group-menu-btn" data-act="group-menu" data-id="${g.id}" aria-label="Group options">⋯</button>
  </div>`;
}
function exampleGroupsHtml() {
  return `<div class="grid2 groups-grid">${EXAMPLE_GROUPS.map(g => `
    <button class="card group-card" data-act="group-example" data-name="${esc(g.name)}">
      <span class="group-ic">${esc(initials(g.name))}</span>
      <span class="group-main"><b>${esc(g.name)}</b>
      <span class="row-sub">${esc(g.kind)} · ${esc(g.area)}</span>
      <span class="row-sub">${esc(g.when)} · ${esc(g.privacy)}</span></span>
      <span class="tag">Example</span></button>`).join("")}</div>`;
}
function viewGroups() {
  const tabs = `<div class="subtabs">
    <button data-act="groups-tab" data-tab="explore" class="${state.groupsTab==="explore"?"on":""}">Explore</button>
    <button data-act="groups-tab" data-tab="mine" class="${state.groupsTab==="mine"?"on":""}">My groups${state.joinRequests.length ? '<span class="badge-dot"></span>' : ""}</button>
    <button data-act="groups-tab" data-tab="places" class="${state.groupsTab==="places"?"on":""}">Places</button></div>`;
  const head = `<main class="screen"><div class="topbar">${logo(true)}
    <button class="avatar-btn" data-act="open-settings" aria-label="Settings">${thumb(state.profile,"")}</button></div>${tabs}`;
  if (state.groupsTab === "places") {
    const q = state.placeQuery.trim().toLowerCase();
    const list = q ? PLACES.filter(p => [p.name,p.kind,p.area,p.vibe].join(" ").toLowerCase().includes(q))
                   : PLACES.slice(0, 8);
    return `${head}
      <div class="searchbar"><input id="place-search" placeholder="Search places" value="${esc(state.placeQuery)}"></div>
      ${list.length ? `<div class="grid2 places-grid">${list.map(p => `
        <button class="card place-card" data-act="place" data-name="${esc(p.name)}">
          <span class="place-art">${placePhoto(p.name) ? `<img src="${placePhoto(p.name)}" alt="" loading="lazy">` : ""}<span class="place-art-name">${esc(p.name)}</span></span>
          <span class="place-body"><span class="tag">${esc(p.kind)}</span>
          <span>${esc(p.area)} · ${esc(p.vibe)}</span></span></button>`).join("")}</div>`
      : `<div class="empty"><div class="big">No places found</div><p class="note">Try coffee, park, Praga…</p></div>`}
</main>`;
  }
  const intro = `<div class="groups-intro"><div>
      <h2 class="page" style="margin:0">Groups</h2></div>
      <button class="btn ghost small" data-act="group-new">+ New group</button></div>
    ${groupsSetupBanner()}`;
  if (state.groupsSetupMissing) return `${head}${intro}${exampleGroupsHtml()}</main>`;
  if (state.groupsLoading && !state.groups.length)
    return `${head}${intro}<div class="empty"><div class="spinner"></div></div></main>`;
  if (state.groupsError)
    return `${head}${intro}<div class="empty"><div class="big">Could not load groups</div>
      <p class="note">${esc(state.groupsError)}</p>
      <button class="btn primary small" data-act="groups-retry">Try again</button></div></main>`;
  if (state.groupsTab === "mine") {
    const mine = state.groups.filter(g => g.my_status === "joined");
    const active = mine.filter(g => !groupEnded(g)), ended = mine.filter(groupEnded);
    const requests = state.joinRequests.length ? `
      <div class="group-label">Join requests — you are admin</div>
      ${state.joinRequests.map((r,i) => `<div class="row-item" style="cursor:default">
        ${thumb(r.person)}
        <span class="row-main"><span class="row-name">${esc(r.person.first_name)}, ${esc(r.person.age)}
          ${r.person.verified ? '<span class="verified">✓</span>' : ""}</span>
        <span class="row-sub">${esc(r.group.name)}</span></span>
        <button class="btn ghost small" data-act="request-decline" data-i="${i}">Decline</button>
        <button class="btn primary small" data-act="request-approve" data-i="${i}">Approve</button>
      </div>`).join("")}` : "";
    return `${head}${intro}${requests}
      ${active.length ? `<div class="grid2 groups-grid">${active.map(groupCard).join("")}</div>`
        : `<div class="empty"><div class="big">No groups yet</div>
           <p class="note">Join one in Explore, or create your own.</p></div>`}
      ${ended.length ? `<div class="group-label" style="margin-top:20px">Ended</div>
        <div class="grid2 groups-grid">${ended.map(groupCard).join("")}</div>` : ""}
    </main>`;
  }
  const hidden = hiddenGroups();
  const q = state.groupQuery.trim().toLowerCase();
  const mine = interestsOf(state.profile);
  const list = state.groups
    .filter(g => !groupEnded(g) && g.my_status !== "blocked" && !hidden.has(g.id))
    .filter(groupDateMatch)
    .filter(g => !q || [g.name, g.purpose, g.area].join(" ").toLowerCase().includes(q))
    .sort((a,b) => (mine.includes(b.purpose) - mine.includes(a.purpose))
      || new Date(a.event_at) - new Date(b.event_at));
  return `${head}${intro}
    <div class="searchbar"><input id="group-search" placeholder="Search groups" value="${esc(state.groupQuery)}"></div>
    ${datePanel()}
    ${list.length ? `<div class="grid2 groups-grid">${list.map(groupCard).join("")}</div>`
      : `<div class="empty"><div class="big">No groups here yet</div>
         <p class="note">Create the first one.</p>
         <button class="btn primary small" data-act="group-new">+ New group</button></div>`}
  </main>`;
}
async function openGroup(id) {
  const g = state.groups.find(x => x.id === id); if (!g) return;
  if (g.my_status === "joined") return openGroupChat(g);
  if (groupEnded(g)) return toast("This group ended.");
  if (g.my_status === "requested") return toast("Request sent. Admin decides.");
  if (g.my_status === "declined") return toast("Admin declined this request.");
  const { data, error } = await sb.rpc("join_group", { p_group_id: id });
  if (error) return toast(/full/i.test(error.message) ? "Group is full." : error.message || "Could not join.");
  await loadGroups();
  const fresh = state.groups.find(x => x.id === id);
  if (data === "joined" && fresh) { toast(`Joined ${fresh.name}`); openGroupChat(fresh); }
  else { toast("Request sent. Admin decides."); render(); }
}
async function openGroupChat(g) {
  state.groupChat = g; state.view = "group-chat";
  state.groupMessages = []; state.groupMembers = [];
  render();
  const cleared = Number(localStorage.getItem("chanceV2GroupCleared:" + g.id) || 0);
  const hiddenMsgs = new Set(JSON.parse(localStorage.getItem("chanceV2HiddenGroupMsgs") || "[]"));
  const [{ data: msgs }, { data: members }] = await Promise.all([
    sb.from("group_messages")
      .select("id,group_id,sender_id,kind,body,place_name,place_kind,place_area,place_vibe,created_at")
      .eq("group_id", g.id).order("created_at", { ascending: true }).limit(300),
    sb.from("group_members").select("user_id,role,status")
      .eq("group_id", g.id).eq("status", "joined"),
  ]);
  state.groupMessages = (msgs || []).filter(m =>
    new Date(m.created_at).getTime() > cleared && !hiddenMsgs.has(m.id));
  if (members?.length) {
    const cols = state.migrationMissing ? PROFILE_COLS_OLD : PROFILE_COLS;
    const { data: people } = await sb.from("profiles").select(cols)
      .in("id", members.map(m => m.user_id));
    const byId = Object.fromEntries((people || []).map(x => [x.id, x]));
    state.groupMembers = members.map(m => ({ ...m, person: byId[m.user_id] }))
      .filter(m => m.person);
  }
  render(); scrollChat();
  if (state.groupChannel) sb.removeChannel(state.groupChannel);
  state.groupChannel = sb.channel("chance-v2-group-" + g.id)
    .on("postgres_changes",
      { event: "INSERT", schema: "public", table: "group_messages", filter: `group_id=eq.${g.id}` },
      payload => {
        if (!state.groupMessages.some(m => m.id === payload.new.id)
            && !state.blockedIds.has(payload.new.sender_id)) {
          state.groupMessages.push(payload.new);
          if (state.view === "group-chat") { render(); scrollChat(); }
        }
      }).subscribe();
}
function groupMemberName(id) {
  if (id === state.user.id) return "You";
  return state.groupMembers.find(m => m.user_id === id)?.person?.first_name || "Member";
}
function viewGroupChat() {
  const g = state.groupChat, ended = groupEnded(g);
  const msgs = state.groupMessages.filter(m => !state.blockedIds.has(m.sender_id));
  return `<main class="chat">
    <header class="chat-head">
      <button class="icon-btn" data-act="group-chat-back" aria-label="Back">←</button>
      <button class="row-item" style="flex:1;padding:0;min-height:52px" data-act="group-info">
        <span class="group-ic">${esc(initials(g.name))}</span>
        <span class="row-main"><span class="row-name">${esc(g.name)}</span>
        <span class="row-sub">${esc(g.purpose)} · ${esc(g.area)} · ${groupWhen(g)}</span></span></button>
      <button class="icon-btn" data-act="group-chat-menu" aria-label="Group options">⋯</button>
    </header>
    <div class="chat-msgs" id="chat-msgs">
      ${msgs.length ? msgs.map(m => `
        <div class="bubble ${m.sender_id===state.user.id?"me":"them"}${m.kind==="place"?" place-bubble":""}"
          data-msg-id="${m.id}" data-sender="${m.sender_id}"
          ${m.kind==="place" && m.place_name ? `data-act="place" data-name="${esc(m.place_name)}"` : ""}>
          ${m.sender_id!==state.user.id ? `<b class="bubble-name">${esc(groupMemberName(m.sender_id))}</b>` : ""}
          ${esc(m.body)}${m.kind==="place" ? `<span class="bubble-tap">Tap to see the place ›</span>` : ""}
          <time>${new Date(m.created_at).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</time></div>`).join("")
      : `<div class="empty"><div class="big">Say hello</div></div>`}
    </div>
    ${ended ? `<div class="composer"><p class="note" style="flex:1">This group ended.</p></div>`
    : `<form class="composer" id="group-composer">
      <button class="icon-btn" type="button" data-act="group-plus" aria-label="Date place">＋</button>
      <textarea id="chat-input" rows="1" maxlength="2000" placeholder="Message…"></textarea>
      <button class="send" type="submit" aria-label="Send">↑</button>
    </form>`}</main>`;
}
async function sendGroupMessage() {
  const input = $("#chat-input"), body = input.value.trim();
  if (!body) return;
  input.value = "";
  const { data, error } = await sb.from("group_messages")
    .insert({ group_id: state.groupChat.id, sender_id: state.user.id, kind: "text", body })
    .select("id,group_id,sender_id,kind,body,place_name,place_kind,place_area,place_vibe,created_at").single();
  if (error) { toast(error.message || "Message not sent."); input.value = body; return; }
  if (!state.groupMessages.some(m => m.id === data.id)) state.groupMessages.push(data);
  render(); scrollChat();
}
function groupInfoSheet() {
  const g = state.groupChat;
  openSheet(`<h3>${esc(g.name)}</h3>
    <p class="note" style="text-align:left">${esc(g.purpose)} · ${esc(g.area)} · ${groupWhen(g)} · ${g.visibility === "open" ? "Open" : "Private"}${groupEnded(g) ? " · Ended" : ` · ${g.places_left} places left`}</p>
    <div class="group-label">Members</div>
    ${state.groupMembers.map(m => `<div class="row-item" style="cursor:default">${thumb(m.person)}
      <span class="row-main"><span class="row-name">${esc(m.person.first_name)}, ${esc(m.person.age)}
      ${m.person.verified ? '<span class="verified">✓</span>' : ""}</span>
      <span class="row-sub">${m.role === "admin" ? "Admin" : esc(m.person.location || "")}</span></span></div>`).join("")
      || `<p class="note" style="text-align:left">No members loaded.</p>`}
    <button class="btn ghost" data-act="sheet-close">Close</button>`);
}
function groupMenuSheet(g, inChat=false) {
  const admin = g.my_role === "admin" && g.my_status === "joined";
  const joined = g.my_status === "joined";
  openSheet(`<h3>${esc(g.name)}</h3>
    ${inChat ? `<button class="menu-row" data-act="group-clear" data-id="${g.id}">Delete chat history</button>` : ""}
    ${joined && !admin ? `<button class="menu-row danger" data-act="group-leave" data-id="${g.id}">Leave group</button>` : ""}
    ${admin ? `<button class="menu-row danger" data-act="group-delete" data-id="${g.id}">Delete group</button>` : ""}
    ${!joined ? `<button class="menu-row" data-act="group-hide" data-id="${g.id}">Hide this group</button>` : ""}
    <button class="menu-row" data-act="group-report" data-id="${g.id}">Report spam</button>
    <button class="btn ghost" data-act="sheet-close">Cancel</button>`);
  state.sheetGroup = g;
}
const GROUP_DURATIONS = [["1 day",1],["3 days",3],["1 week",7],["1 month",30],["No end",0]];
function newGroupSheet() {
  if (state.groupsSetupMissing)
    return toast("Run supabase-004-groups.sql first, then create real groups.");
  delete editState.g_purpose; delete editState.g_visibility; delete editState.g_duration;
  const today = new Date().toISOString().slice(0,10);
  openSheet(`<div class="sheet-scroll"><h3>New group</h3>
    <label class="field">Group name<input id="g-name" maxlength="60" placeholder="Sunday football"></label>
    <div class="group-label">Purpose</div>${chipRow("g_purpose", INTERESTS, "")}
    <label class="field">Area<input id="g-area" maxlength="80" placeholder="Mokotów, Warsaw"></label>
    <div class="group-label">Who can join?</div>${chipRow("g_visibility", ["Open","Private"], "")}
    <div class="form-2col">
      <label class="field">Date<input id="g-date" type="date" min="${today}"></label>
      <label class="field">Time<input id="g-time" type="time"></label>
    </div>
    <div class="group-label">How long?</div>${chipRow("g_duration", GROUP_DURATIONS.map(d=>d[0]), "")}
    <label class="field">Places<input id="g-capacity" type="number" min="2" max="100" placeholder="12"></label>
    <p class="error" id="g-error"></p></div>
    <div class="sheet-foot">
      <button class="btn ghost" data-act="sheet-close">Cancel</button>
      <button class="btn primary" data-act="group-create">Create group</button>
    </div>`);
}
async function createGroup(btn) {
  const err = $("#g-error");
  const name = $("#g-name").value.trim(), area = $("#g-area").value.trim();
  const date = $("#g-date").value, time = $("#g-time").value;
  const capacity = Number($("#g-capacity").value);
  if (name.length < 2) return err.textContent = "Write a group name.";
  if (!editState.g_purpose) return err.textContent = "Choose a purpose.";
  if (area.length < 2) return err.textContent = "Write the area.";
  if (!editState.g_visibility) return err.textContent = "Choose Open or Private.";
  if (!date || !time) return err.textContent = "Pick date and time.";
  if (!editState.g_duration) return err.textContent = "Choose how long.";
  if (!capacity || capacity < 2 || capacity > 100) return err.textContent = "Places: 2 to 100.";
  const eventAt = new Date(`${date}T${time}`);
  if (isNaN(eventAt) || eventAt < new Date(Date.now() - 864e5))
    return err.textContent = "Pick a future date.";
  const days = GROUP_DURATIONS.find(d => d[0] === editState.g_duration)[1];
  const endsAt = days ? new Date(eventAt.getTime() + days * 864e5) : null;
  btn.disabled = true;
  const { data, error } = await sb.rpc("create_group", {
    p_name: name, p_purpose: editState.g_purpose, p_area: area,
    p_visibility: editState.g_visibility.toLowerCase(),
    p_event_at: eventAt.toISOString(),
    p_ends_at: endsAt ? endsAt.toISOString() : null,
    p_capacity: capacity,
  });
  btn.disabled = false;
  if (error) return err.textContent = error.message || "Could not create group.";
  closeSheet();
  await loadGroups();
  state.groupsTab = "mine"; render();
  const g = state.groups.find(x => x.id === data);
  toast("Group created — you are admin");
  if (g) openGroupChat(g);
}
async function decideRequest(i, approve) {
  const r = state.joinRequests[i]; if (!r) return;
  const { error } = await sb.rpc("decide_join_request", {
    p_group_id: r.group.id, p_user_id: r.person.id, p_approve: approve });
  if (error) return toast(/full/i.test(error.message) ? "Group is full." : error.message);
  toast(approve ? `${r.person.first_name} approved` : `${r.person.first_name} declined`);
  await loadGroups(); render();
}
function groupPlacePicker() {
  openSheet(`<div class="sheet-scroll"><h3>Date place</h3>
    ${PLACES.map(p => `<button class="menu-row" data-act="group-place-send" data-name="${esc(p.name)}">
      <span style="flex:1">${esc(p.name)}</span><span class="row-sub">${esc(p.kind)} · ${esc(p.area)}</span></button>`).join("")}
    </div><div class="sheet-foot"><button class="btn ghost" data-act="sheet-close">Cancel</button></div>`);
}
async function sendPlaceToGroup(groupId, name) {
  const p = PLACES.find(x => x.name === name); if (!p) return;
  const { error } = await sb.rpc("send_group_place", {
    p_group_id: groupId, p_name: p.name, p_kind: p.kind, p_area: p.area, p_vibe: p.vibe });
  if (error) return toast(error.message || "Not sent.");
  closeSheet();
  const g = state.groups.find(x => x.id === groupId);
  toast(`Sent to ${g ? g.name : "group"}`);
  if (state.view === "group-chat" && state.groupChat?.id === groupId) openGroupChat(state.groupChat);
}

/* ---------------- Matches / Likes ---------------- */
async function loadMatches() {
  if (!state.user) return;
  const { data: rows, error } = await sb.from("matches")
    .select("id,user_a,user_b,created_at")
    .or(`user_a.eq.${state.user.id},user_b.eq.${state.user.id}`)
    .order("created_at", { ascending: false });
  if (error) { console.error(error); return; }
  const seen = new Set(), unique = [];
  for (const m of rows || []) {
    const other = m.user_a === state.user.id ? m.user_b : m.user_a;
    if (seen.has(other)) continue;   // never show duplicate conversations
    seen.add(other); unique.push({ ...m, otherId: other });
  }
  if (!unique.length) { state.matches = []; if (state.view==="app"&&state.tab==="matches") render(); return; }
  const cols = state.migrationMissing ? PROFILE_COLS_OLD : PROFILE_COLS;
  const { data: people } = await sb.from("profiles").select(cols)
    .in("id", unique.map(m => m.otherId));
  const byId = Object.fromEntries((people || []).map(p => [p.id, p]));
  const { data: msgs } = await sb.from("messages")
    .select("match_id,body,created_at,sender_id")
    .in("match_id", unique.map(m => m.id))
    .order("created_at", { ascending: false }).limit(200);
  const last = {};
  for (const msg of msgs || []) if (!last[msg.match_id]) last[msg.match_id] = msg;
  state.matches = unique.filter(m => byId[m.otherId]).map(m => ({
    matchId: m.id, person: byId[m.otherId], last: last[m.match_id] || null,
    createdAt: m.created_at,
  })).sort((x,y) => new Date(y.last?.created_at || y.createdAt) - new Date(x.last?.created_at || x.createdAt));
  if (state.view === "app" && state.tab === "matches") render();
}
async function loadLikes() {
  if (!state.user || state.migrationMissing) { state.likes = []; return; }
  state.likesLoading = true;
  const { data, error } = await sb.rpc("get_likes_received", { p_limit: 50 });
  state.likesLoading = false;
  if (error) {
    if (/function|schema cache/i.test(error.message || "")) state.migrationMissing = true;
    state.likes = [];
  } else state.likes = data || [];
  if (state.view === "app") render();
}
function viewMatches() {
  const head = `<main class="screen"><div class="topbar">${logo(true)}
    <button class="avatar-btn" data-act="open-settings" aria-label="Settings">${thumb(state.profile,"")}</button></div>
    <div class="subtabs">
      <button data-act="matches-tab" data-tab="chats" class="${state.matchesTab==="chats"?"on":""}">Chats</button>
      <button data-act="matches-tab" data-tab="likes" class="${state.matchesTab==="likes"?"on":""}">Likes</button>
    </div>${setupBanner()}`;
  if (state.matchesTab === "likes") {
    if (state.likesLoading) return `${head}<div class="empty"><div class="spinner"></div></div></main>`;
    if (!state.likes.length) return `${head}<div class="empty">
      <div class="big">No likes yet</div><p class="note">When someone likes you, they appear here. Free.</p></div></main>`;
    return `${head}<div class="grid2">${state.likes.map((p,i) => {
      const url = photosOf(p)[0];
      return `<div class="like-card">
        <button class="like-photo" data-act="like-profile" data-i="${i}">
          ${url ? `<img src="${esc(url)}" alt="" onerror="this.remove()">` : esc(initials(p.first_name))}</button>
        <div class="like-body">
          <b>${esc(p.first_name)}, ${esc(p.age)} ${p.verified?'<span class="verified">✓</span>':""}</b>
          <span class="row-sub">${esc(p.location || "")}</span>
          ${p.like_message ? `<span class="like-msg">“${esc(p.like_message)}”</span>` : ""}
          <span class="like-actions">
            <button class="btn ghost" data-act="like-pass" data-i="${i}" aria-label="Pass">✕</button>
            <button class="btn primary" data-act="like-back" data-i="${i}">Like back</button>
          </span></div></div>`;
    }).join("")}</div></main>`;
  }
  if (!state.matches.length) return `${head}<div class="empty">
    <div class="big">No matches yet</div><p class="note">Like someone in Swipe. If they like you back, chat starts here.</p>
    <button class="btn primary small" data-act="tab" data-tab="home">Go to Swipe</button></div></main>`;
  return `${head}<div>${state.matches.map((m,i) => `
    <button class="row-item" data-act="open-chat" data-i="${i}">
      ${thumb(m.person)}
      <span class="row-main"><span class="row-name">${esc(m.person.first_name)}
        ${m.person.verified?'<span class="verified">✓</span>':""}</span>
      <span class="row-sub">${esc(m.last ? (m.last.sender_id===state.user.id ? "You: " : "") + m.last.body : "Matched — say hello")}</span></span>
      <span class="row-sub">${m.last ? new Date(m.last.created_at).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"}) : ""}</span>
    </button>`).join("")}</div></main>`;
}
async function likeBack(i, isLike) {
  const p = state.likes[i]; if (!p) return;
  const { error } = await sb.from("user_likes").upsert(
    { liker_id: state.user.id, liked_id: p.id, is_like: isLike },
    { onConflict: "liker_id,liked_id" });
  if (error) return toast(error.message || "Could not save.");
  state.likes.splice(i, 1); render();
  if (isLike) { await loadMatches(); checkMatch(p); }
}

/* ---------------- Chat ---------------- */
async function openChat(i) {
  state.chat = state.matches[i]; state.view = "chat"; state.messages = [];
  render();
  const { data, error } = await sb.from("messages")
    .select("id,match_id,sender_id,body,created_at")
    .eq("match_id", state.chat.matchId).order("created_at", { ascending: true }).limit(300);
  if (!error) state.messages = data || [];
  render(); scrollChat();
  if (state.channel) sb.removeChannel(state.channel);
  state.channel = sb.channel("chance-v2-" + state.chat.matchId)
    .on("postgres_changes",
      { event: "INSERT", schema: "public", table: "messages", filter: `match_id=eq.${state.chat.matchId}` },
      payload => {
        if (!state.messages.some(m => m.id === payload.new.id)) {
          state.messages.push(payload.new);
          if (state.view === "chat") { render(); scrollChat(); }
        }
      }).subscribe();
}
function scrollChat() {
  const el = $("#chat-msgs"); if (el) el.scrollTop = el.scrollHeight;
}
function viewChat() {
  const p = state.chat.person;
  return `<main class="chat">
    <header class="chat-head">
      <button class="icon-btn" data-act="chat-back" aria-label="Back">←</button>
      <button class="row-item" style="flex:1;padding:0;min-height:52px" data-act="chat-profile">
        ${thumb(p)}<span class="row-main"><span class="row-name">${esc(p.first_name)}
        ${p.verified?'<span class="verified">✓</span>':""}</span>
        <span class="row-sub">${esc(p.location || "")}</span></span></button>
      <button class="icon-btn" data-act="chat-menu" aria-label="Chat options">⋯</button>
    </header>
    <div class="chat-msgs" id="chat-msgs">
      ${state.messages.length ? state.messages.map(m => `
        <div class="bubble ${m.sender_id===state.user.id?"me":"them"}">${esc(m.body)}
          <time>${new Date(m.created_at).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</time></div>`).join("")
      : `<div class="empty"><div class="big">Say hello</div></div>`}
    </div>
    <form class="composer" id="composer">
      <textarea id="chat-input" rows="1" maxlength="2000" placeholder="Message…"></textarea>
      <button class="send" type="submit" aria-label="Send">↑</button>
    </form></main>`;
}
async function sendMessage() {
  const input = $("#chat-input"), body = input.value.trim();
  if (!body) return;
  input.value = "";
  const { data, error } = await sb.from("messages")
    .insert({ match_id: state.chat.matchId, sender_id: state.user.id, body })
    .select("id,match_id,sender_id,body,created_at").single();
  if (error) { toast(error.message || "Message not sent."); input.value = body; return; }
  if (!state.messages.some(m => m.id === data.id)) state.messages.push(data);
  render(); scrollChat();
}
async function blockPerson(p, after) {
  const { error } = await sb.from("blocks").insert({ blocker_id: state.user.id, blocked_id: p.id });
  if (error && !/duplicate|unique/i.test(error.message || "")) return toast(error.message);
  toast(`${p.first_name} blocked`);
  state.deck = state.deck.filter(x => x.id !== p.id);
  state.likes = state.likes.filter(x => x.id !== p.id);
  state.matches = state.matches.filter(m => m.person.id !== p.id);
  closeSheet(); after && after();
}
async function reportPerson(p, reason) {
  const { error } = await sb.from("reports").insert(
    { reporter_id: state.user.id, reported_id: p.id, reason });
  if (error) return toast(error.message || "Report not sent.");
  toast("Report sent. Thank you.");
  closeSheet();
}
async function deleteChat() {
  const { error } = await sb.rpc("delete_match", { p_match_id: state.chat.matchId });
  if (error) {
    toast(/function|schema cache/i.test(error.message || "")
      ? "Delete needs the setup SQL (supabase-003)."
      : error.message || "Could not delete chat.");
    return;
  }
  state.matches = state.matches.filter(m => m.matchId !== state.chat.matchId);
  closeSheet(); state.view = "app"; state.tab = "matches"; state.matchesTab = "chats";
  render(); toast("Chat deleted");
}

/* ---------------- Settings / Edit ---------------- */
function viewSettings() {
  const theme = localStorage.getItem("chanceV2Theme") || "light";
  const themeBtn = (v,label,title) => `<button class="seg-btn${theme===v?" on":""}" data-act="theme" data-value="${v}" title="${title}">${label}</button>`;
  return `<main class="screen">
    <div class="topbar"><button class="icon-btn" data-act="settings-back" aria-label="Back">←</button>
      ${logo(true)}<span style="width:46px"></span></div>
    <div class="card" style="display:flex;gap:14px;align-items:center;margin-bottom:16px">
      ${thumb(state.profile)}<div><b style="font-size:19px">${esc(state.profile?.first_name || "")}, ${esc(state.profile?.age || "")}</b>
      <div class="row-sub">${esc(state.profile?.location || "")}</div></div></div>
    ${setupBanner()}
    <div class="card">
      <button class="menu-row" data-act="open-edit">Edit Profile <span class="chev">›</span></button>
      <div class="theme-row"><span>Theme</span><span class="segmented">${themeBtn("light","Light","Light")}${themeBtn("cocoa","Cocoa","Warm cocoa dark")}${themeBtn("black","Black","True black")}</span></div>
      <div class="menu-row"><span>Language</span><span class="row-sub">English</span></div>
      <div class="switch-row"><span>Show me in Swipe</span>
        <button class="switch${state.profile?.is_visible!==false?" on":""}" data-act="visibility" aria-label="Show me in Swipe"><i></i></button></div>
      <button class="menu-row" data-act="logout">Log out <span class="chev">›</span></button>
      <button class="menu-row danger" data-act="delete-account">Delete account</button>
    </div></main>`;
}
function viewEdit() {
  const p = state.profile;
  return `<main class="reg">
    <button class="back" data-act="settings-back2">← Settings</button>
    <h2>Edit Profile</h2>
    <div class="group-label">Photo</div>${cropHtml(p.avatar_url)}
    <input id="r-photo" type="file" accept="image/jpeg,image/png,image/webp" hidden>
    <label class="field">Name<input id="e-name" maxlength="40" value="${esc(p.first_name || "")}"></label>
    <label class="field">City<input id="e-city" maxlength="80" value="${esc(p.location || "")}"></label>
    <label class="field">About you<textarea id="e-bio" maxlength="500">${esc(p.bio || "")}</textarea></label>
    <label class="field">Studies or work<input id="e-work" maxlength="120" value="${esc(p.studies_work || "")}"></label>
    <div class="group-label">I am</div>${chipRow("e_gender", GENDERS, p.gender || "")}
    <div class="group-label">Looking for</div>${chipRow("e_looking", LOOKING, p.looking_for || [], true)}
    <div class="group-label">What are you looking for?</div>${chipRow("e_intention", INTENTIONS, p.intention || "")}
    <div class="group-label">Interests</div>${chipRow("e_interests", INTERESTS, interestsOf(p), true)}
    <p class="error" id="e-error"></p>
    <button class="btn primary" data-act="edit-save">Save</button></main>`;
}
const editState = {};
async function saveEdit(btn) {
  const p = state.profile, err = $("#e-error");
  const fields = {
    id: state.user.id,
    first_name: $("#e-name").value.trim(), location: $("#e-city").value.trim(),
    bio: $("#e-bio").value.trim() || null,
    gender: editState.e_gender ?? p.gender,
    looking_for: editState.e_looking ?? p.looking_for,
    intention: editState.e_intention ?? p.intention,
    interests: editState.e_interests ?? interestsOf(p),
    studies_work: $("#e-work").value.trim() || null,
  };
  if (!fields.first_name || !fields.location) return err.textContent = "Name and city are needed.";
  if (!fields.gender || !(fields.looking_for||[]).length) return err.textContent = "Choose I am and Looking for.";
  btn.disabled = true;
  try {
    if (state.crop) fields.avatar_url = await uploadPhoto();
    const { error } = await sb.from("profiles").upsert(fields, { onConflict: "id" });
    if (error) throw error;
    state.crop = null; await loadProfile();
    state.view = "settings"; render(); toast("Profile saved");
    loadDeck();
  } catch (e) { err.textContent = e.message || "Could not save."; btn.disabled = false; }
}

/* ---------------- Sheets ---------------- */
function openSheet(html) {
  $("#sheet-root").innerHTML = `<div class="sheet-back" data-act="sheet-back">
    <div class="sheet" role="dialog">${html}</div></div>`;
}
function closeSheet() { $("#sheet-root").innerHTML = ""; }
function profileSheet(p, actions="") {
  const photos = photosOf(p), url = photos[0];
  const ints = interestsOf(p);
  openSheet(`
    <div class="profile-hero">${url ? `<img src="${esc(url)}" alt="" onerror="this.remove()">` : esc(initials(p.first_name))}</div>
    <h3>${esc(p.first_name)}, ${esc(p.age)} ${p.verified?'<span class="verified">✓</span>':""}</h3>
    ${p.location ? `<div class="kv"><b>City</b><span>${esc(p.location)}</span></div>` : ""}
    ${p.intention ? `<div class="kv"><b>Looking for</b><span>${esc(p.intention)}</span></div>` : ""}
    ${p.studies_work ? `<div class="kv"><b>Studies / work</b><span>${esc(p.studies_work)}</span></div>` : ""}
    ${p.bio ? `<div class="kv"><b>About</b><span>${esc(p.bio)}</span></div>` : ""}
    ${ints.length ? `<div class="chips">${ints.map(i=>`<span class="chip on">${esc(i)}</span>`).join("")}</div>` : ""}
    ${actions}
    <button class="menu-row" data-act="sheet-report" data-id="${p.id}">Report</button>
    <button class="menu-row danger" data-act="sheet-block" data-id="${p.id}">Block</button>
    <button class="btn ghost" data-act="sheet-close">Close</button>`);
  state.sheetPerson = p;
}
function filtersSheet() {
  const f = state.filters;
  openSheet(`<div class="sheet-scroll"><h3>Filters</h3>
    <div class="group-label">Age</div>
    <div class="age-row"><input id="flt-min" type="number" min="18" max="99" value="${f.ageMin}">
      <span>to</span><input id="flt-max" type="number" min="18" max="99" value="${f.ageMax}"></div>
    <div class="switch-row"><span>Verified only</span>
      <button class="switch${f.verified?" on":""}" id="flt-verified" aria-label="Verified only"><i></i></button></div>
    <div class="group-label">Interests</div>
    ${chipRow("flt_interests", INTERESTS, f.interests, true)}</div>
    <div class="sheet-foot">
      <button class="btn ghost" data-act="filters-clear">Clear all</button>
      <button class="btn primary" data-act="filters-apply">Show people</button>
    </div>`);
  editState.flt_interests = [...f.interests];
  $("#flt-verified").onclick = e => e.currentTarget.classList.toggle("on");
}
function textSheet(p) {
  openSheet(`<h3>Text ${esc(p.first_name)}</h3>
    <label class="field"><textarea id="like-text" maxlength="500" placeholder="Write to ${esc(p.first_name)}…"></textarea></label>
    <button class="btn primary" data-act="text-send">Send with like</button>
    <button class="btn ghost" data-act="sheet-close">Cancel</button>`);
  $("#like-text").focus();
}
function chatMenuSheet() {
  openSheet(`<h3>${esc(state.chat.person.first_name)}</h3>
    <button class="menu-row danger" data-act="chat-delete">Delete chat</button>
    <button class="menu-row" data-act="chat-report">Report spam</button>
    <button class="menu-row danger" data-act="chat-block">Block</button>
    <button class="btn ghost" data-act="sheet-close">Cancel</button>`);
}
function reportSheet(p) {
  const reasons = [["spam","Spam or scam"],["harassment","Harassment"],["fake_profile","Fake profile"],
    ["inappropriate_photo","Inappropriate photo"],["underage","Underage"],["other","Other"]];
  openSheet(`<h3>Report ${esc(p.first_name)}</h3>
    ${reasons.map(([v,label]) => `<button class="menu-row" data-act="report-reason" data-value="${v}">${label}</button>`).join("")}
    <button class="btn ghost" data-act="sheet-close">Cancel</button>`);
  state.sheetPerson = p;
}
function placeSheet(name) {
  const p = PLACES.find(x => x.name === name); if (!p) return;
  const targets = state.matches.map((m,i) =>
    `<button class="menu-row" data-act="place-send" data-i="${i}" data-name="${esc(name)}">
      ${thumb(m.person)}<span style="flex:1;margin-left:11px">${esc(m.person.first_name)}</span></button>`).join("");
  const myGroups = state.groups.filter(g => g.my_status === "joined" && !groupEnded(g));
  const groupTargets = myGroups.map(g =>
    `<button class="menu-row" data-act="place-send-group" data-id="${g.id}" data-name="${esc(name)}">
      <span class="group-ic" style="width:44px;height:44px;font-size:17px">${esc(initials(g.name))}</span>
      <span style="flex:1;margin-left:11px">${esc(g.name)}</span></button>`).join("");
  openSheet(`<div class="place-art place-art-big">${placePhoto(p.name) ? `<img src="${placePhoto(p.name)}" alt="">` : ""}<span class="place-art-name">${esc(p.name)}</span></div>
    <h3>${esc(p.name)}</h3>
    <p class="note" style="text-align:left">${esc(p.kind)} · ${esc(p.area)} · ${esc(p.vibe)}</p>
    <div class="group-label">Send to…</div>
    ${targets ? `<div class="group-label">Matches</div>${targets}` : ""}
    ${groupTargets ? `<div class="group-label">My groups</div>${groupTargets}` : ""}
    ${!targets && !groupTargets ? `<p class="note" style="text-align:left">Match or join a group first, then send a place.</p>` : ""}
    <button class="btn ghost" data-act="sheet-close">Close</button>`);
}
async function sendPlace(i, name) {
  const m = state.matches[i]; if (!m) return;
  const { error } = await sb.from("messages").insert({
    match_id: m.matchId, sender_id: state.user.id,
    body: `📍 Date place: ${name}`,
  });
  if (error) return toast(error.message || "Not sent.");
  closeSheet(); toast(`Sent to ${m.person.first_name}`); loadMatches();
}

function groupMessageMenu(msgId, senderId) {
  const own = senderId === state.user.id;
  const person = state.groupMembers.find(m => m.user_id === senderId)?.person;
  openSheet(`<h3>${esc(groupMemberName(senderId))}</h3>
    ${own ? `<button class="menu-row danger" data-act="group-msg-delete" data-id="${msgId}">Delete for everyone</button>` : ""}
    <button class="menu-row" data-act="group-msg-hide" data-id="${msgId}">Delete for me</button>
    ${!own && person ? `<button class="menu-row danger" data-act="group-msg-block" data-id="${senderId}">Block sender</button>
    <button class="menu-row" data-act="group-msg-report" data-id="${senderId}">Report spam</button>` : ""}
    <button class="btn ghost" data-act="sheet-close">Cancel</button>`);
  state.sheetPerson = person || null;
}

/* ---------------- render + events ---------------- */
function render() {
  const app = $("#app");
  const views = {
    welcome: viewWelcome, login: viewLogin, signup: viewSignup, forgot: viewForgot,
    "check-email": viewCheckEmail, recovery: viewRecovery, register: viewRegister,
    app: viewApp, chat: viewChat, "group-chat": viewGroupChat,
    settings: viewSettings, edit: viewEdit,
  };
  app.innerHTML = (views[state.view] || viewWelcome)();
  bindCrop();
  const composer = $("#composer") || $("#group-composer");
  if (composer) {
    const isGroup = composer.id === "group-composer";
    composer.onsubmit = e => { e.preventDefault(); isGroup ? sendGroupMessage() : sendMessage(); };
    const input = $("#chat-input");
    const grow = () => { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 120) + "px"; };
    input.addEventListener("input", grow); grow();
  }
  document.querySelectorAll(".chat-msgs .bubble[data-msg-id]").forEach(b => {
    let timer = null;
    b.addEventListener("pointerdown", () => {
      timer = setTimeout(() => groupMessageMenu(b.dataset.msgId, b.dataset.sender), 550);
    });
    ["pointerup","pointerleave","pointercancel"].forEach(ev =>
      b.addEventListener(ev, () => clearTimeout(timer)));
  });
  const gsearch = $("#group-search");
  if (gsearch) gsearch.oninput = () => {
    state.groupQuery = gsearch.value;
    const pos = gsearch.selectionStart; render();
    const s2 = $("#group-search"); s2.focus(); s2.setSelectionRange(pos, pos);
  };
  const search = $("#place-search");
  if (search) search.oninput = () => {
    state.placeQuery = search.value;
    const pos = search.selectionStart; render();
    const s2 = $("#place-search"); s2.focus(); s2.setSelectionRange(pos, pos);
  };
}
document.addEventListener("click", async e => {
  const chip = e.target.closest("[data-chip]");
  if (chip) {
    const name = chip.dataset.chip, value = chip.dataset.value, multi = chip.dataset.multi === "true";
    const store = /^(e_|flt_|g_)/.test(name) ? editState : state.reg;
    if (multi) {
      const arr = store[name] || (store[name] = []);
      const i = arr.indexOf(value);
      if (i >= 0) arr.splice(i, 1); else arr.push(value);
      chip.classList.toggle("on");
    } else {
      store[name] = value;
      chip.parentNode.querySelectorAll(".chip").forEach(c => c.classList.toggle("on", c === chip));
    }
    return;
  }
  const el = e.target.closest("[data-act]");
  // Swipe photo tap: left of centre = previous picture, centre/right = next.
  if (!el && e.target.closest("#swipe-photo")) {
    const p = state.deck[state.deckIdx], photos = p ? photosOf(p) : [];
    if (photos.length > 1) {
      const rect = e.target.closest("#swipe-photo").getBoundingClientRect();
      const left = (e.clientX - rect.left) < rect.width / 2;
      state.photoIdx = (state.photoIdx + (left ? -1 : 1) + photos.length) % photos.length;
      render();
    }
    return;
  }
  if (!el) return;
  const act = el.dataset.act;
  if (act === "sheet-back" && e.target !== el) return;
  const actions = {
    "go-welcome": () => { state.view = "welcome"; render(); },
    "go-login": () => { state.view = "login"; render(); },
    "go-signup": () => { state.view = "signup"; render(); },
    "go-forgot": () => { state.view = "forgot"; render(); },
    "login": () => doLogin(el), "signup": () => doSignup(el), "forgot": () => doForgot(el),
    "recovery-save": async () => {
      const pass = $("#f-pass").value;
      if (pass.length < 8) return $("#f-error").textContent = "Password needs at least 8 characters.";
      const { error } = await sb.auth.updateUser({ password: pass });
      if (error) $("#f-error").textContent = error.message;
      else { history.replaceState(null, "", location.pathname); toast("Password saved"); onSession((await sb.auth.getSession()).data.session, "RECOVERY_DONE"); }
    },
    "photo-choose": () => $("#r-photo")?.click(),
    "reg-back": () => { readRegFields(); state.reg.chapter--; render(); },
    "reg-next": () => {
      const problem = validateChapter();
      if (problem) return $("#r-error").textContent = problem;
      if (state.reg.chapter < 3) { state.reg.chapter++; render(); }
      else finishRegistration(el);
    },
    "tab": () => { state.tab = el.dataset.tab; state.view = "app"; render();
      if (state.tab === "matches") { loadMatches(); loadLikes(); }
      if (state.tab === "groups") loadGroups(); },
    "groups-tab": () => { state.groupsTab = el.dataset.tab; render(); loadGroups(); },
    "group-date": () => { state.groupDate = el.dataset.value; render(); },
    "groups-retry": () => loadGroups(),
    "group-open": () => openGroup(el.dataset.id),
    "group-menu": () => { const g = state.groups.find(x => x.id === el.dataset.id); if (g) groupMenuSheet(g); },
    "group-new": () => newGroupSheet(),
    "group-create": () => createGroup(el),
    "request-approve": () => decideRequest(Number(el.dataset.i), true),
    "request-decline": () => decideRequest(Number(el.dataset.i), false),
    "group-chat-back": () => { state.view = "app"; state.tab = "groups"; render(); loadGroups(); },
    "group-info": () => groupInfoSheet(),
    "group-chat-menu": () => groupMenuSheet(state.groupChat, true),
    "group-plus": () => groupPlacePicker(),
    "group-place-send": () => sendPlaceToGroup(state.groupChat.id, el.dataset.name),
    "place-send-group": () => sendPlaceToGroup(el.dataset.id, el.dataset.name),
    "group-clear": () => {
      localStorage.setItem("chanceV2GroupCleared:" + el.dataset.id, String(Date.now()));
      state.groupMessages = []; closeSheet(); render(); toast("History deleted for you");
    },
    "group-hide": () => {
      const hidden = hiddenGroups(); hidden.add(el.dataset.id);
      localStorage.setItem("chanceV2HiddenGroups", JSON.stringify([...hidden]));
      closeSheet(); render(); toast("Group hidden");
    },
    "group-leave": () => openSheet(`<h3>Leave group?</h3>
      <button class="btn danger" data-act="group-leave-confirm" data-id="${el.dataset.id}">Leave group</button>
      <button class="btn ghost" data-act="sheet-close">Cancel</button>`),
    "group-leave-confirm": async () => {
      const { error } = await sb.from("group_members").delete()
        .eq("group_id", el.dataset.id).eq("user_id", state.user.id);
      if (error) return toast(error.message);
      closeSheet(); state.view = "app"; state.tab = "groups"; state.groupsTab = "mine";
      await loadGroups(); render(); toast("Left group");
    },
    "group-delete": () => openSheet(`<h3>Delete group?</h3>
      <p>Group, members and messages are deleted for everyone.</p>
      <button class="btn danger" data-act="group-delete-confirm" data-id="${el.dataset.id}">Delete group</button>
      <button class="btn ghost" data-act="sheet-close">Cancel</button>`),
    "group-delete-confirm": async () => {
      const { error } = await sb.from("groups").delete().eq("id", el.dataset.id);
      if (error) return toast(error.message);
      closeSheet(); state.view = "app"; state.tab = "groups"; state.groupsTab = "mine";
      await loadGroups(); render(); toast("Group deleted");
    },
    "group-report": async () => {
      const { error } = await sb.from("group_reports").insert({
        reporter_id: state.user.id, group_id: el.dataset.id, reason: "spam" });
      if (error) return toast(error.message || "Report not sent.");
      closeSheet(); toast("Report sent. Thank you.");
    },
    "group-msg-delete": async () => {
      const { error } = await sb.from("group_messages").delete().eq("id", el.dataset.id);
      if (error) return toast(error.message);
      state.groupMessages = state.groupMessages.filter(m => m.id !== el.dataset.id);
      closeSheet(); render();
    },
    "group-msg-hide": () => {
      const hidden = new Set(JSON.parse(localStorage.getItem("chanceV2HiddenGroupMsgs") || "[]"));
      hidden.add(el.dataset.id);
      localStorage.setItem("chanceV2HiddenGroupMsgs", JSON.stringify([...hidden]));
      state.groupMessages = state.groupMessages.filter(m => m.id !== el.dataset.id);
      closeSheet(); render();
    },
    "group-msg-block": () => {
      state.blockedIds.add(el.dataset.id);
      if (state.sheetPerson) blockPerson(state.sheetPerson, () => render());
      else { closeSheet(); render(); }
    },
    "group-msg-report": async () => {
      const { error } = await sb.from("group_reports").insert({
        reporter_id: state.user.id, group_id: state.groupChat.id,
        reported_user_id: el.dataset.id, reason: "spam" });
      if (error) return toast(error.message || "Report not sent.");
      closeSheet(); toast("Report sent. Thank you.");
    },
    "matches-tab": () => { state.matchesTab = el.dataset.tab; render(); loadLikes(); },
    "open-settings": () => { state.view = "settings"; render(); },
    "settings-back": () => { state.view = "app"; render(); },
    "settings-back2": () => { state.crop = null; state.view = "settings"; render(); },
    "open-edit": () => { Object.keys(editState).forEach(k => delete editState[k]); state.crop = null; state.view = "edit"; render(); },
    "edit-save": () => saveEdit(el),
    "theme": () => { localStorage.setItem("chanceV2Theme", el.dataset.value); applyTheme(); render(); },
    "visibility": async () => {
      const next = state.profile.is_visible === false;
      const { error } = await sb.from("profiles").update({ is_visible: next }).eq("id", state.user.id);
      if (error) return toast(error.message);
      state.profile.is_visible = next; render();
      toast(next ? "You are visible in Swipe" : "Hidden from Swipe");
    },
    "logout": async () => { await sb.auth.signOut(); state.view = "welcome"; state.profile = null; render(); },
    "delete-account": () => openSheet(`<h3>Delete account?</h3>
      <p>Your profile, photos, likes, matches and messages are deleted. This cannot be undone.</p>
      <button class="btn danger" data-act="delete-confirm">Delete my account</button>
      <button class="btn ghost" data-act="sheet-close">Keep my account</button>`),
    "delete-confirm": async () => {
      const { error } = await sb.rpc("delete_my_account_data");
      if (error) return toast(error.message || "Could not delete.");
      await sb.auth.signOut(); closeSheet(); state.view = "welcome"; render(); toast("Account deleted");
    },
    "retry": () => onSession({ user: state.user }, "RETRY"),
    "retry-deck": () => loadDeck(),
    "pass": () => swipe(false), "like": () => swipe(true),
    "text-like": () => textSheet(state.deck[state.deckIdx]),
    "text-send": () => { const t = $("#like-text").value.trim(); closeSheet(); swipe(true, t || null); },
    "open-profile": () => profileSheet(state.deck[state.deckIdx]),
    "open-filters": () => filtersSheet(),
    "filters-apply": () => {
      state.filters = {
        ageMin: Math.max(18, Number($("#flt-min").value) || 18),
        ageMax: Math.min(99, Number($("#flt-max").value) || 60),
        verified: $("#flt-verified").classList.contains("on"),
        interests: editState.flt_interests || [],
      };
      if (state.filters.ageMax < state.filters.ageMin) state.filters.ageMax = state.filters.ageMin;
      localStorage.setItem("chanceV2Filters2", JSON.stringify(state.filters));
      closeSheet(); loadDeck();
    },
    "filters-clear": () => {
      state.filters = { ageMin: 18, ageMax: 60, verified: false, interests: [] };
      localStorage.setItem("chanceV2Filters2", JSON.stringify(state.filters));
      closeSheet(); loadDeck();
    },
    "like-back": () => likeBack(Number(el.dataset.i), true),
    "like-pass": () => likeBack(Number(el.dataset.i), false),
    "like-profile": () => profileSheet(state.likes[Number(el.dataset.i)]),
    "open-chat": () => openChat(Number(el.dataset.i)),
    "chat-back": () => { state.view = "app"; state.tab = "matches"; render(); loadMatches(); },
    "chat-profile": () => profileSheet(state.chat.person),
    "chat-menu": () => chatMenuSheet(),
    "chat-delete": () => openSheet(`<h3>Delete chat?</h3>
      <p>The match and messages are deleted for both of you.</p>
      <button class="btn danger" data-act="chat-delete-confirm">Delete chat</button>
      <button class="btn ghost" data-act="sheet-close">Cancel</button>`),
    "chat-delete-confirm": () => deleteChat(),
    "chat-block": () => blockPerson(state.chat.person, () => { state.view="app"; state.tab="matches"; render(); }),
    "chat-report": () => reportSheet(state.chat.person),
    "sheet-block": () => blockPerson(state.sheetPerson, () => render()),
    "sheet-report": () => reportSheet(state.sheetPerson),
    "report-reason": () => reportPerson(state.sheetPerson, el.dataset.value),
    "go-likes": () => { state.tab = "matches"; state.matchesTab = "likes"; state.view = "app"; render(); loadLikes(); },
    "group-create-soon": () => newGroupSheet(),
    "group-example": () => {
      const g = EXAMPLE_GROUPS.find(x => x.name === el.dataset.name); if (!g) return;
      openSheet(`<h3>${esc(g.name)}</h3>
        <p class="note" style="text-align:left">${esc(g.kind)} · ${esc(g.area)} · ${esc(g.when)} · ${esc(g.privacy)}</p>
        <p class="note" style="text-align:left">Example — run supabase-004-groups.sql for real groups.</p>
        <button class="btn ghost" data-act="sheet-close">Close</button>`);
    },
    "place": () => placeSheet(el.dataset.name),
    "place-send": () => sendPlace(Number(el.dataset.i), el.dataset.name),
    "sheet-close": () => closeSheet(),
    "sheet-back": () => closeSheet(),
  };
  if (actions[act]) actions[act]();
});
