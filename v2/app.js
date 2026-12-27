"use strict";
/* Chance Version 2 — connected core.
   Real Supabase auth/profiles/swipe/likes/matches/chat.
   Real Groups (supabase-004) + Places 175 + voice messages (supabase-008).
   Publishable key only — never a service_role key in frontend. */
const SUPABASE_URL = "https://denkrcmpwsleqvxkqoog.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_ZEkjRRrTvWLKOlVNOfDHlA_PfHOL8nh";
const sb = window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
}) : null;

const tr = text => window.ChanceI18n ? window.ChanceI18n.t(text) : text;
const appLocale = () => window.ChanceI18n ? window.ChanceI18n.locale : "en-GB";
const translateUi = root => { if (window.ChanceI18n) window.ChanceI18n.translateDOM(root); };
const INTERESTS = ["Football","Running","Gym","Cycling","Hiking","Swimming","Coffee","Cooking","Baking","Tea","Street food","Cinema","Books","Live music","Photography","Art","Travel","Languages","Animals","Nature","Games","Making things"];
const INTENTIONS = ["Something real","Long-term","Dates","Short-term","New people","Chat first","Not sure yet"];
const GROUP_PURPOSES = ["Drinks","Football","Coffee","Food","Cinema","Music","Gym","Walks","Other"];
const GENDERS = ["Man","Woman","Other"];
const LOOKING = ["Men","Women","Others"];
const PHOTO_SLOTS = ["Face","Full","Activity","Friends","Travel","You"];
const PROMPTS = ["The way to my heart is…","I'm looking for…","A perfect Sunday is…","Two truths and a lie…","My simple pleasure is…","I geek out on…","Best travel story…","Coffee, tea, or…?"];
const PROFILE_LANGUAGES = ["English","Polski","O'zbekcha","Русский","Українська","Deutsch","Français","Español"];
const EDUCATION_LEVELS = ["School","College","University","Master's","PhD","Other education"];
const starSignOf = dob => { const m=/^\d{4}-(\d{2})-(\d{2})$/.exec(dob||""); if(!m) return "";
  const md=+m[1]*100+ +m[2];
  const signs=[[119,"Capricorn"],[218,"Aquarius"],[320,"Pisces"],[419,"Aries"],[520,"Taurus"],[620,"Gemini"],[722,"Cancer"],[822,"Leo"],[922,"Virgo"],[1022,"Libra"],[1121,"Scorpio"],[1221,"Sagittarius"],[1231,"Capricorn"]];
  return signs.find(([limit])=>md<=limit)?.[1]||"Capricorn"; };
let PLACES = [];
let PLACE_PICKS = [];
let placesLoadPromise = null;
let placesLoadError = false;
const placePhotoFailed = new Set();
const placePhotoChunks = {};
function loadScriptOnce(src) {
  return new Promise((resolve, reject) => {
    const el = document.createElement("script");
    el.src = src; el.onload = resolve; el.onerror = reject;
    document.head.appendChild(el);
  });
}
function ensurePlaces() {
  if (PLACES.length) return Promise.resolve(PLACES);
  if (!placesLoadPromise) { placesLoadError = false; placesLoadPromise = loadScriptOnce("places-data.js?v=8").then(() => {
    PLACES = window.CHANCE_PLACES || [];
    PLACE_PICKS = window.CHANCE_PLACE_PICKS || [];
    if (state.view === "app" && state.tab === "groups" && state.groupsTab === "places") render();
    return PLACES;
  }).catch(err => { placesLoadPromise = null; placesLoadError = true; if (state.view === "app" && state.tab === "groups" && state.groupsTab === "places") render(); throw err; }); }
  return placesLoadPromise;
}
function ensurePlacePhotos(places) {
  const kinds = [...new Set((places || []).map(x => x.kindKey).filter(Boolean))];
  let changed = false;
  kinds.forEach(kind => {
    if (!placePhotoChunks[kind] && !placePhotoFailed.has(kind)) {
      placePhotoChunks[kind] = loadScriptOnce(`places-photos-${kind}.js?v=8`)
        .then(() => { changed = true; })
        .catch(() => { delete placePhotoChunks[kind]; placePhotoFailed.add(kind); });
    }
  });
  const pending = kinds.map(k => placePhotoChunks[k]).filter(Boolean);
  if (pending.length) Promise.allSettled(pending).then(() => {
    if (!changed) return;
    if (document.querySelector(".place-card,.place-art-big,.picker-row,.place-bubble")) {
      if ($("#sheet-root").innerHTML && state.sheetPlace) {
        if ($("#place-send-confirm")) placeSendSheet(state.sheetPlace); else placeSheet(state.sheetPlace);
      } else if (state.view === "app" || state.view === "chat" || state.view === "group-chat") render();
    }
  });
}
const placeByName = name => PLACES.find(x => x.name === name);
const placePhoto = name => (window.CHANCE_PLACE_PHOTOS || {})[name] || "";
const PLACE_VIBES = [["first","First date"],["quiet","Quiet"],["fun","Fun"],["romantic","Romantic"],["cozy","Cozy"],["lively","Lively"],["talk","Easy to talk"],["outdoors","Outdoors"],["indoors","Indoors"],["rainy","Rainy day"],["sunset","Sunset"],["active","Active"]];
const PLACE_KINDS = ["Coffee","Book cafe","Library","Gardens","Walk","Food","Dessert","Drinks","Cinema","Culture","Activity","Football","Computer gaming","Shopping"];
const placeBudgetLabel = b => ["Free","zł","złzł","złzłzł"][b] || "";
const placeDurationLabel = d => ({quick:"Quick · under 1 hour",medium:"1–2 hours",long:"Half day"}[d] || d);
function placeSearchText(p) {
  return [p.name,p.short,p.kind,p.area,p.searchWords,(p.vibes||[]).join(" "),(p.tags||[]).join(" ")].join(" ");
}
function filteredPlaces() {
  const q = state.placeQuery.trim();
  const saved = savedPlaces();
  const active = q || state.placeKinds.length || state.placeVibes.length ||
    state.placeBudget || state.placeDistance || state.placeWhen || state.placeDuration || state.placeSavedOnly;
  if (!active) return PLACE_PICKS.map(placeByName).filter(Boolean);
  return PLACES.filter(p =>
    (!state.placeKinds.length || state.placeKinds.includes(p.kind)) &&
    (!state.placeVibes.length || state.placeVibes.every(v => (p.vibes||[]).includes(v))) &&
    (!state.placeBudget || state.placeBudget === "any" || p.budget === Number(state.placeBudget)) &&
    (!state.placeDistance || state.placeDistance === "any" || p.distance <= Number(state.placeDistance)) &&
    (!state.placeWhen || state.placeWhen === "any" || (p.when||[]).includes(state.placeWhen)) &&
    (!state.placeDuration || state.placeDuration === "any" || p.duration === state.placeDuration) &&
    (!state.placeSavedOnly || saved.includes(p.name)) &&
    searchMatch(placeSearchText(p), q));
}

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
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob || "");
  if (!m) return null;
  const y=+m[1], mo=+m[2], d=+m[3], check=new Date(Date.UTC(y,mo-1,d));
  if (check.getUTCFullYear()!==y||check.getUTCMonth()!==mo-1||check.getUTCDate()!==d) return null;
  const now=new Date(); let a=now.getFullYear()-y;
  if (now.getMonth()+1<mo || (now.getMonth()+1===mo && now.getDate()<d)) a--;
  return a;
};
const normalizeSearch = v => String(v||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/ł/g,"l").replace(/đ/g,"d");
const safeJsonSet = key => { try { const v=JSON.parse(localStorage.getItem(key)||"[]"); return new Set(Array.isArray(v)?v:[]); } catch { return new Set(); } };
let toastTimer = null;
function toast(msg) {
  const t = $("#toast"); t.hidden = false; t.textContent = tr(msg);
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
  groupHasOlder: false, groupLoadingOlder: false,
  blockedIds: new Set(),
  matchesTab: "chats",     // chats|likes
  deck: [], deckIdx: 0, photoIdx: 0, deckLoading: false, deckError: "",
  matches: [], likes: [], likesLoading: false,
  chat: null, messages: [], channel: null, chatHasOlder: false, chatLoadingOlder: false,
  filters: (() => { try { const f = JSON.parse(localStorage.getItem("chanceV2Filters3") || "null");
    if (f) return { ageMin: Number.isFinite(f.ageMin)?f.ageMin:null, ageMax: Number.isFinite(f.ageMax)?f.ageMax:null, verified: !!f.verified, interests: Array.isArray(f.interests)?f.interests.filter(x=>INTERESTS.includes(x)):[] }; } catch {}
    return { ageMin: null, ageMax: null, verified: false, interests: [] }; })(),
  reg: null, crop: null, placeQuery: "", placeKinds: [], placeVibes: [], placeBudget: null, placeDistance: null, placeWhen: null, placeDuration: null, placeSavedOnly: false,
  likePhotoIdx: {}, busy: {}, editChapter: null, myPhotos: [], myPhotosLoaded: false, editFieldsMissing: false, sheetMatch: null, sheetPerson: null, sheetPhotoIdx: 0,
  sheetActions: "", sheetPlace: "", placeTarget: null, suppressClickUntil: 0,
  settingsPanel: false, settingsSection: null, settingsFieldsMissing: false,
  feedbackDraft: { category: "", message: "", contact: "" }, feedbackSent: false,
  snoozeChoice: null, blockedProfiles: null,
  pwOpen: false, pwBusy: false, pwDone: false,
  notifyChannel: null, notifyDots: { matches:false, groups:false, likes:false },
  pushStatus: "unknown", pushBusy: false,
  moderationRole: null, accountStatus: null, moderationSetupMissing: false,
  adminTab: "open", adminQueue: [], adminAppeals: [], adminFeedback: [], adminLoading: false,
  adminError: "", adminDecision: null, appealDraft: "",
  verification: { loaded:false, loading:false, setupMissing:false, request:null, stage:"idle", pose:"", consent:false, stream:null, blob:null, url:"", busy:false, error:"" },
  deckReloadQueued: false, groupsReloadQueued: false, joinRequestsError: "", uploadedPath: "", chatDraft: "",
};
let historyDepth = 0, lastHistorySig = null, restoringHistory = false;
let historyStack = []; // sig per depth, to know what Back would actually reach
function applyTheme() {
  const t = localStorage.getItem("chanceV2Theme") || "light";
  document.documentElement.dataset.theme = t === "light" ? "" : t;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = t === "black" ? "#000000" : t === "cocoa" ? "#2B1E17" : "#FFF9F2";
}
applyTheme();
function setViewportHeight() {
  const vv = window.visualViewport;
  const h = vv?.height || window.innerHeight;
  const root = document.documentElement.style;
  root.setProperty("--vvh", h + "px");
  // iOS pans the visual viewport when the keyboard opens; fixed chat/sheets
  // must follow offsetTop or the composer ends up at the top of the screen.
  root.setProperty("--vvt", (vv?.offsetTop || 0) + "px");
  document.body?.classList.toggle("kb-open", !!vv && h < window.innerHeight * 0.85);
}
setViewportHeight();
window.addEventListener("resize", setViewportHeight);
window.addEventListener("orientationchange", () => setTimeout(setViewportHeight, 60));
window.visualViewport?.addEventListener("resize", setViewportHeight);
window.visualViewport?.addEventListener("scroll", setViewportHeight);
function resetUserState() {
  removeHint(); cleanupVerification(); cleanupVoice(); stopVoicePlayer(); signedVoiceUrls.clear();
  if (state.channel && sb) sb.removeChannel(state.channel);
  if (state.groupChannel && sb) sb.removeChannel(state.groupChannel);
  stopNotifyChannel();
  Object.assign(state, {
    user: null, profile: null, migrationMissing: false, loadError: "",
    tab: "home", groupsTab: "explore", groups: [], groupsLoading: false,
    groupsSetupMissing: false, groupsError: "", groupDate: "all", groupQuery: "",
    joinRequests: [], joinRequestsError: "", groupChat: null, groupMessages: [],
    groupHasOlder: false, groupLoadingOlder: false, chatHasOlder: false, chatLoadingOlder: false,
    groupMembers: [], groupChannel: null, matchesTab: "chats", deck: [], deckIdx: 0,
    photoIdx: 0, deckLoading: false, deckError: "", matches: [], likes: [],
    likesLoading: false, chat: null, messages: [], channel: null, reg: null,
    crop: null, placeQuery: "", placeKinds: [], placeVibes: [], placeBudget: null, placeDistance: null, placeWhen: null, placeDuration: null, placeSavedOnly: false,
    likePhotoIdx: {}, busy: {}, editChapter: null, myPhotos: [], myPhotosLoaded: false, editFieldsMissing: false, sheetMatch: null, sheetPerson: null, sheetActions: "",
    sheetPlace: "", placeTarget: null, uploadedPath: "",
    settingsPanel: false, settingsSection: null, settingsFieldsMissing: false,
    feedbackDraft: { category: "", message: "", contact: "" }, feedbackSent: false,
    snoozeChoice: null, blockedProfiles: null,
    pwOpen: false, pwBusy: false, pwDone: false,
    notifyDots: { matches:false, groups:false, likes:false }, pushStatus: "unknown", pushBusy: false,
    moderationRole: null, accountStatus: null, moderationSetupMissing: false,
    adminTab: "open", adminQueue: [], adminAppeals: [], adminFeedback: [], adminLoading: false,
    adminError: "", adminDecision: null, appealDraft: "",
  verification: { loaded:false, loading:false, setupMissing:false, request:null, stage:"idle", pose:"", consent:false, stream:null, blob:null, url:"", busy:false, error:"" },
  });
  state.blockedIds = new Set(); signedPhotoCache.clear(); preloadedPhotos.clear(); signingPhotos.clear(); try { sessionStorage.removeItem("chanceV2SignedPhotos"); } catch {}
  Object.keys(editState).forEach(k => delete editState[k]);
  ["chanceV2HiddenGroups","chanceV2SavedPlaces","chanceV2HiddenMsgs",
   "chanceV2HiddenGroupMsgs","chanceV2Filters3"].forEach(k => localStorage.removeItem(k));
  Object.keys(localStorage).filter(k => k.startsWith("chanceV2GroupCleared:") || k.startsWith("chanceV2Seen:"))
    .forEach(k => localStorage.removeItem(k));
  state.filters = { ageMin: null, ageMax: null, verified: false, interests: [] };
  closeSheet();
}

function profileComplete(p) {
  if (!p) return false;
  const age = ageFromDob(p.date_of_birth);
  if (age === null || age < 18 || age > 100) return false;
  if (state.migrationMissing) return !!(p.first_name && p.location);
  return !!(p.first_name && p.gender && (p.looking_for||[]).length &&
            p.location && p.intention && (p.interests||[]).length && p.avatar_url);
}
const canUseApp = () => !!state.user && profileComplete(state.profile) && !accountRestricted();
const PROFILE_COLS = "id,first_name,age,location,avatar_url,bio,interests,gender,looking_for,intention,verified,studies_work,headline,education,languages,height_cm,show_height,show_star,prompts,summary_text,summary_visible,snoozed_until";
const PROFILE_COLS_EDIT = "id,first_name,age,location,avatar_url,bio,interests,gender,looking_for,intention,verified,studies_work,headline,education,languages,height_cm,show_height,show_star,prompts,summary_text,summary_visible";
const PROFILE_COLS_V2 = "id,first_name,age,location,avatar_url,bio,interests,gender,looking_for,intention,verified,studies_work";
const PROFILE_COLS_OLD = "id,first_name,age,location,avatar_url,bio,interests";
async function loadProfile() {
  state.migrationMissing = false; state.editFieldsMissing = false; state.settingsFieldsMissing = false;
  let { data, error } = await sb.from("profiles").select(PROFILE_COLS).eq("id", state.user.id).maybeSingle();
  if (error && /column|schema cache/i.test(error.message || "")) {
    // SQL013 not run yet: snooze column missing, rest works.
    state.settingsFieldsMissing = true;
    ({ data, error } = await sb.from("profiles").select(PROFILE_COLS_EDIT).eq("id", state.user.id).maybeSingle());
  }
  if (error && /column|schema cache/i.test(error.message || "")) {
    state.editFieldsMissing = true;
    ({ data, error } = await sb.from("profiles").select(PROFILE_COLS_V2).eq("id", state.user.id).maybeSingle());
  }
  if (error && /column|schema cache/i.test(error.message || "")) {
    state.migrationMissing = true;
    ({ data, error } = await sb.from("profiles").select(PROFILE_COLS_OLD).eq("id", state.user.id).maybeSingle());
  }
  if (error) throw error;
  state.profile = data || { id: state.user.id };
  // Auto-wake: an expired snooze stops hiding (SQL also compares by time).
  if (state.profile.snoozed_until && new Date(state.profile.snoozed_until) <= new Date()) {
    state.profile.snoozed_until = null;
    sb.from("profiles").update({ snoozed_until: null }).eq("id", state.user.id).then(() => {}, () => {});
  }
  if (!state.migrationMissing) {
    const { data: dob, error: dobErr } = await sb.rpc("get_my_date_of_birth");
    // Transient DOB failure must surface as a load error (retry), never as
    // a complete profile; a missing RPC leaves DOB unset, so completeness
    // routes the account back to registration instead of into the app.
    if (dobErr && !/function|schema cache|does not exist/i.test(dobErr.message || "")) throw dobErr;
    if (dob) state.profile.date_of_birth = dob;
  }
  return state.profile;
}
function interestsOf(p) {
  const v = p?.interests;
  if (Array.isArray(v)) return v;
  if (typeof v === "string") { try { const parsed = JSON.parse(v); return Array.isArray(parsed) ? parsed : []; } catch { return []; } }
  return [];
}
function photosOf(p) {
  const list = Array.isArray(p?.photos) ? p.photos.filter(Boolean) : [];
  if (!list.length && p?.avatar_url) list.push(p.avatar_url);
  return list;
}
/* Stage 10 private profile photos: DB may hold a storage path (new) or an
   old public URL. Display via short-lived signed URLs, batch-signed and
   cached. v43 root cause of slow pictures: only Swipe ever probed/used
   the resized transform, so profile/group/Likes/chat downloaded the full
   900x1200 original (up to 2 MB) for every picture, even 44px avatars,
   and every reload re-signed (new URL = HTTP-cache miss = re-download).
   Now every surface signs a right-sized transform variant directly
   (hero/card/thumb), falls back to the original only if a transform
   actually fails, preloads the next likely pictures, and reuses signed
   URLs for the tab session so the browser cache can hit. */
const signedPhotoCache = new Map(); // "variant|path" -> {url, exp}
const signingPhotos = new Map(); // "variant|path" -> Promise (dedupe)
const preloadedPhotos = new Map(); // display url -> Image (decode/cache warm)
let photoTransformWorks = null; // null=untested, true/false this session
const PHOTO_PLACEHOLDER = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";
const PHOTO_VARIANTS = {
  hero:  { width: 640, height: 853, resize: "cover", quality: 68 },
  card:  { width: 384, height: 512, resize: "cover", quality: 65 },
  thumb: { width: 192, height: 192, resize: "cover", quality: 65 },
  original: null,
};
const photoVariant = v => (photoTransformWorks === false || !PHOTO_VARIANTS[v]) && v !== "original"
  ? "original" : (v || "hero");
const photoKey = (path, variant) => `${photoVariant(variant)}|${path}`;
function photoPath(value) {
  if (!value || typeof value !== "string") return "";
  const clean = value.split("?")[0];
  const marker = "/profile-photos/";
  if (clean.includes(marker)) {
    try { return decodeURIComponent(clean.split(marker)[1]); } catch { return clean.split(marker)[1]; }
  }
  if (/^https?:\/\//i.test(value) || value.startsWith("blob:") || value.startsWith("data:")) return "";
  return clean.replace(/^\/+/, "");
}
function freshPhoto(path, variant = "hero") {
  const hit = signedPhotoCache.get(photoKey(path, variant));
  return hit && hit.exp > Date.now() + 60000 ? hit : null;
}
function photoSrc(value, variant = "hero") {
  const path = photoPath(value);
  if (!path) {
    // Allowlist: only our Supabase storage origin, blob/data previews.
    if (!value) return "";
    if (value.startsWith("blob:") || value.startsWith("data:")) return value;
    try { return new URL(value).origin === new URL(SUPABASE_URL).origin ? value : PHOTO_PLACEHOLDER; }
    catch { return PHOTO_PLACEHOLDER; }
  }
  return freshPhoto(path, variant)?.url || PHOTO_PLACEHOLDER;
}
function photoAttrs(value, variant = "hero") {
  const path = photoPath(value);
  return path ? ` data-photo-path="${esc(path)}" data-photo-variant="${esc(variant)}" data-photo-fallback="${esc(value)}"` : "";
}
function photoImg(value, extra = "", variant = "hero") {
  return value ? `<img src="${esc(photoSrc(value, variant))}" alt="" decoding="async"${photoAttrs(value, variant)}${extra}>` : "";
}
/* Signed URLs survive reloads inside the tab (sessionStorage only,
   cleared on sign-out): same URL -> browser HTTP cache hit instead of
   re-signing + re-downloading every picture. */
function persistPhotoCache() {
  try {
    const rows = [...signedPhotoCache.entries()]
      .filter(([, h]) => h.exp > Date.now() + 60000).slice(-240);
    sessionStorage.setItem("chanceV2SignedPhotos", JSON.stringify(rows));
  } catch {}
}
function restorePhotoCache() {
  try {
    for (const [key, hit] of JSON.parse(sessionStorage.getItem("chanceV2SignedPhotos") || "[]"))
      if (hit?.url && hit.exp > Date.now() + 60000) signedPhotoCache.set(key, hit);
  } catch {}
}
restorePhotoCache();
async function signPhotoPaths(values, variant = "hero") {
  variant = photoVariant(variant);
  const paths = [...new Set((values || []).map(photoPath).filter(Boolean))]
    .filter(path => !freshPhoto(path, variant));
  if (!paths.length || !sb || !state.user) return;
  const todo = paths.filter(path => !signingPhotos.has(photoKey(path, variant)));
  if (todo.length) {
    const job = (async () => {
      const bucket = sb.storage.from("profile-photos");
      const transform = PHOTO_VARIANTS[variant];
      const { data, error } = await bucket.createSignedUrls(todo, 3600,
        transform ? { transform } : undefined).catch(e => ({ error: e }));
      const rows = (data || []).filter(r => r.signedUrl);
      if ((error || !rows.length) && transform) {
        // Transform unavailable (e.g. plan): originals from now on.
        photoTransformWorks = false;
        return signPhotoPaths(todo, "original");
      }
      if (error) throw error;
      if (transform) photoTransformWorks = true;
      rows.forEach((row, i) => {
        signedPhotoCache.set(photoKey(row.path || todo[i], variant),
          { url: row.signedUrl, exp: Date.now() + 3600000 });
      });
      persistPhotoCache();
    })();
    todo.forEach(path => signingPhotos.set(photoKey(path, variant), job));
    job.finally(() => todo.forEach(path => {
      if (signingPhotos.get(photoKey(path, variant)) === job)
        signingPhotos.delete(photoKey(path, variant));
    })).catch(() => {});
  }
  await Promise.allSettled(paths.map(path => signingPhotos.get(photoKey(path, variant))).filter(Boolean));
}
function preloadPhotoUrl(url, priority = "low") {
  if (!url || url === PHOTO_PLACEHOLDER) return null;
  let img = preloadedPhotos.get(url);
  if (!img) {
    img = new Image();
    img.decoding = "async";
    if ("fetchPriority" in img) img.fetchPriority = priority;
    img.src = url;
    if (img.decode) img.decode().catch(() => {});
    preloadedPhotos.set(url, img);
    if (preloadedPhotos.size > 80)
      preloadedPhotos.delete(preloadedPhotos.keys().next().value);
  } else if (priority === "high" && "fetchPriority" in img) img.fetchPriority = "high";
  return img;
}
async function preloadPhotos(values, priority = "low", variant = "hero") {
  const list = (values || []).filter(Boolean);
  if (!list.length) return;
  await signPhotoPaths(list, variant).catch(() => {});
  list.forEach((v, i) => preloadPhotoUrl(photoSrc(v, variant),
    i === 0 && priority === "high" ? "high" : "low"));
}
/* Window: all photos of the current card (tap-through ready) + main
   photos of the next 3 cards, signed in ONE batch, decoded ahead. */
function deckPhotoWindow() {
  const cur = state.deck[state.deckIdx];
  const values = cur ? [...photosOf(cur)] : [];
  for (let i = 1; i <= 3; i++) {
    const next = state.deck[state.deckIdx + i];
    if (next) values.push(photosOf(next)[0]);
  }
  return values.filter(Boolean);
}
async function preloadDeckPhotos() {
  const values = deckPhotoWindow();
  if (!values.length) return;
  await signPhotoPaths(values, "hero").catch(() => {});
  const cur = state.deck[state.deckIdx];
  const curPhotos = cur ? photosOf(cur) : [];
  values.forEach(v => preloadPhotoUrl(photoSrc(v, "hero"),
    v === curPhotos[state.photoIdx] ? "high" : "low"));
}
/* A transform that fails at download time (signing succeeded): switch
   the session to originals and swap this img to the original URL. */
async function photoImgError(img) {
  const path = img.dataset.photoPath; if (!path || img.dataset.photoRetried) return;
  img.dataset.photoRetried = "1";
  if ((img.dataset.photoVariant || "hero") !== "original") {
    photoTransformWorks = false;
    await signPhotoPaths([path], "original").catch(() => {});
    const hit = freshPhoto(path, "original");
    if (hit && img.isConnected) { img.src = hit.url; return; }
  }
  if (img.dataset.photoFallback?.startsWith("http")) img.src = img.dataset.photoFallback;
}
async function hydratePhotos(root) {
  if (!root || !sb || !state.user) return;
  const imgs = [...root.querySelectorAll("img[data-photo-path]")];
  imgs.forEach(img => { img.onerror = () => photoImgError(img); });
  if (imgs.length) {
    const byVariant = {};
    imgs.forEach(img => {
      const v = img.dataset.photoVariant || "hero";
      (byVariant[v] = byVariant[v] || []).push(img.dataset.photoPath);
    });
    await Promise.all(Object.entries(byVariant)
      .map(([v, paths]) => signPhotoPaths(paths, v).catch(() => {})));
  }
  imgs.forEach(img => {
    const hit = freshPhoto(img.dataset.photoPath, img.dataset.photoVariant || "hero");
    if (hit && img.isConnected && img.src !== hit.url) {
      img.src = hit.url;
      const host = img.closest("[data-ambient]");
      if (host) host.dataset.ambient = hit.url;
    } else if (!hit && img.dataset.photoFallback?.startsWith("http")
        && img.src === PHOTO_PLACEHOLDER) img.src = img.dataset.photoFallback;
  });
  applyAmbient(root);
}
async function resolvePhotoUrl(value) {
  const path = photoPath(value);
  if (!path) return value || "";
  await signPhotoPaths([value], "original").catch(() => {});
  const hit = freshPhoto(path, "original");
  if (hit) return hit.url; // crop/re-crop needs full quality
  return /^https?:\/\//i.test(value) ? value : "";
}
function thumb(p, cls = "thumb") {
  const url = photosOf(p)[0];
  return `<span class="${cls}"><span class="thumb-initials">${esc(initials(p?.first_name))}</span>${photoImg(url, "", "thumb")}</span>`;
}

/* ---------------- boot / auth state ---------------- */
let booted = false;
async function loadBlocked() {
  if (!state.user) return;
  const { data, error } = await sb.from("blocks").select("blocked_id")
    .eq("blocker_id", state.user.id);
  if (error) throw error;
  state.blockedIds = new Set((data || []).map(r => r.blocked_id));
}
async function onSession(session, event) {
  if (event === "TOKEN_REFRESHED" || event === "USER_UPDATED") return;
  if (event === "SIGNED_IN" && state.user && session?.user?.id === state.user.id
      && !["welcome","login","signup","forgot","check-email","boot"].includes(state.view)) return;
  if (event === "SIGNED_OUT") {
    resetUserState();
    state.view = "welcome"; render(); return;
  }
  if (session?.user && state.user && session.user.id !== state.user.id) resetUserState();
  state.user = session?.user || null;
  if (event === "PASSWORD_RECOVERY" || /type=recovery/.test(location.hash)) {
    state.view = "recovery"; render(); return;
  }
  if (!state.user) {
    if (!["login","signup","forgot","check-email"].includes(state.view)) state.view = "welcome";
    render(); return;
  }
  state.loadError = "";
  try {
    await loadProfile();
    await loadBlocked();
    await loadModerationState();
    if (accountRestricted()) {
      state.view = "restricted"; state.settingsPanel = false;
    } else if (!profileComplete(state.profile)) {
      if (state.view !== "register" || !state.reg) startRegistration();
    } else if (!["app","chat","group-chat","settings","edit","admin"].includes(state.view)) {
      state.view = "app";
    }
  } catch (e) {
    state.loadError = e.message || "Could not load your profile.";
    state.view = "load-error"; state.settingsPanel = false;
  }
  render();
  if (state.view === "app" && canUseApp()) { loadDeck(); loadMatches(); loadLikes(); loadGroups(); }
  if (canUseApp()) { startNotifyChannel(); consumePushHash(); }
}
if (sb) sb.auth.onAuthStateChange((event, session) => { if (booted) onSession(session, event); });
(async () => {
  $("#boot-logo").innerHTML = logo();
  if (!sb) {
    $("#app").innerHTML = `<main class="welcome"><div class="hero"><h1>Could not load Chance</h1>
      <p class="note" style="text-align:left">Check your connection, then try again.</p></div>
      <button class="btn primary" onclick="location.reload()">Try again</button></main>`;
    translateUi($("#app"));
    return;
  }
  const { data, error } = await sb.auth.getSession();
  booted = true;
  if (error) {
    state.loadError = error.message || "Could not load your session.";
    state.view = "load-error"; render(); return;
  }
  onSession(data.session, "INITIAL");
})();

function viewLoadError() {
  return `<main class="screen"><div class="empty" style="padding-top:30dvh">
    <div class="big">Something broke</div><p class="note">${esc(state.loadError || "Could not load your profile.")}</p>
    <button class="btn primary small" data-act="retry">Try again</button></div></main>`;
}
async function retryLoad() {
  state.loadError = ""; state.view = "boot"; render();
  const { data, error } = await sb.auth.getSession();
  if (error) {
    state.loadError = error.message || "Could not load your session.";
    state.view = "load-error"; render(); return;
  }
  onSession(data.session, "RETRY");
}

/* ---------------- signed-out views ---------------- */
function viewWelcome() {
  return `<main class="welcome">
    <div class="welcome-logo">${logo()}</div>
    <div class="hero"><h1>Where connections become <em>endless.</em></h1></div>
    <button class="btn primary" data-act="go-signup">Get Started</button>
    <div style="height:12px"></div>
    <button class="btn ghost" data-act="go-login">I Already Have an Account</button>
  </main>`;
}
function authShell(title, inner, backAct = "go-welcome") {
  return `<main class="auth"><button class="back" data-act="${backAct}">← Back</button>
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
    <button class="btn primary" data-act="recovery-save">Save new password</button>`, "recovery-cancel");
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
  err.textContent = ""; $("#f-ok").textContent = "";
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
    bio: p.bio || "", studies_work: p.studies_work || "",
  };
  state.crop = null;
  state.view = "register";
}
function dobFields(prefix, iso) {
  const [y,m,d] = (iso || "").split("-");
  return `<div class="dob-row">
    <label class="field">Day<input id="${prefix}-day" inputmode="numeric" maxlength="2" placeholder="dd" value="${esc(d || "")}"></label>
    <label class="field">Month<input id="${prefix}-month" inputmode="numeric" maxlength="2" placeholder="mm" value="${esc(m || "")}"></label>
    <label class="field">Year<input id="${prefix}-year" inputmode="numeric" maxlength="4" placeholder="yyyy" value="${esc(y || "")}"></label>
  </div>`;
}
function readDob(prefix) {
  const d = $("#" + prefix + "-day")?.value.trim(), m = $("#" + prefix + "-month")?.value.trim(),
        y = $("#" + prefix + "-year")?.value.trim();
  if (!d && !m && !y) return "";
  if (!/^\d{1,2}$/.test(d || "") || !/^\d{1,2}$/.test(m || "") || !/^\d{4}$/.test(y || "")) return "invalid";
  const iso = `${y}-${m.padStart(2,"0")}-${d.padStart(2,"0")}`;
  return ageFromDob(iso) === null ? "invalid" : iso;
}
function chipRow(name, options, selected, multi=false) {
  const sel = multi ? selected : [selected];
  return `<div class="chips">${options.map(o =>
    `<button type="button" class="chip${sel.includes(o) ? " on" : ""}" data-chip="${name}" data-value="${esc(o)}" data-multi="${multi}" aria-pressed="${sel.includes(o)}">${esc(o)}</button>`).join("")}</div>`;
}
function viewRegister() {
  const r = state.reg, names = ["Basics","Looking for","Interests"];
  let body = "";
  if (r.chapter === 1) {
    body = `
      <label class="field">Your name<input id="r-name" maxlength="40" value="${esc(r.first_name)}" placeholder="First name"></label>
      <div class="group-label">Date of birth</div>${dobFields("r", r.date_of_birth)}
      ${r.date_of_birth && ageFromDob(r.date_of_birth) !== null ? `<p class="note" style="text-align:left">Age ${ageFromDob(r.date_of_birth)}</p>` : ""}
      <div class="group-label">I am</div>${chipRow("gender", GENDERS, r.gender)}
      <div class="group-label">Looking for</div>${chipRow("looking_for", LOOKING, r.looking_for, true)}
      <label class="field">City<input id="r-city" maxlength="80" value="${esc(r.location)}" placeholder="Warsaw"></label>
      <div class="group-label">Your photo</div>
      ${cropHtml(r.photoUrl)}
      <input id="r-photo" type="file" accept="image/*,.heic,.heif,.avif,.gif,.bmp,.tif,.tiff,.jfif,.jxl,.svg" class="file-hidden" aria-label="Choose photo">`;
  } else if (r.chapter === 2) {
    body = `<div class="group-label">What are you looking for?</div>
      ${chipRow("intention", INTENTIONS, r.intention)}
`;
  } else {
    body = `<div class="group-label">Pick your interests</div>
      ${chipRow("interests", INTERESTS, r.interests, true)}`;
  }
  return `<main class="reg">
    <div>${logo(true)}</div>
    <div class="chapters">${names.map((n,i) => `<span class="${r.chapter===i+1?"on":""}">${n}</span>`).join("")}</div>
    ${state.migrationMissing ? `<div class="setup-banner" style="margin:0">Chance is finishing setup. Try again in a little while.</div>` : ""}
    ${body}
    <p class="error" id="r-error"></p>
    <div class="reg-foot">
      ${r.chapter > 1 ? `<button class="btn ghost" data-act="reg-back">Back</button>` : `<button class="btn ghost" data-act="logout">Log out</button>`}
      <button class="btn primary" id="reg-next" data-act="reg-next">${r.chapter === 3 ? "Create profile" : "Continue"}</button>
    </div></main>`;
}
function readRegFields() {
  const r = state.reg;
  if ($("#r-name")) r.first_name = ($("#r-name").value || "").trim();
  if ($("#r-day")) r.date_of_birth = readDob("r");
  if ($("#r-city")) r.location = ($("#r-city").value || "").trim();
  if ($("#r-bio")) r.bio = ($("#r-bio").value || "").trim();
  if ($("#r-work")) r.studies_work = ($("#r-work").value || "").trim();
}
function validateChapter() {
  const r = state.reg; readRegFields();
  if (r.chapter === 1) {
    if (!r.first_name) return "Write your name.";
    const age = ageFromDob(r.date_of_birth);
    if (!r.date_of_birth || r.date_of_birth === "invalid" || age === null) return "Write your date of birth as dd/mm/yyyy.";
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

function updateRegNext() {
  const btn = $("#reg-next");
  if (btn && state.view === "register") btn.disabled = !!validateChapter();
}
/* Photo crop: drag + zoom, exact Swipe shape (3:4), no guide lines. */
function cropHtml(existingUrl) {
  if (state.crop) {
    const c = state.crop;
    const wide = c.natW && c.natH && (c.natW / c.natH) > 0.75;
    const size = wide ? `height:${100*c.zoom}%;width:auto` : `width:${100*c.zoom}%;height:auto`;
    return `<div class="crop-wrap" id="crop-wrap">
        <img id="crop-img" src="${esc(c.url)}" alt="" draggable="false"
          style="${size};transform:translate(-50%,-50%) translate(${c.x}px,${c.y}px)">
      </div>
      <input id="crop-zoom" type="range" min="1" max="3" step="0.01" value="${c.zoom}" aria-label="Zoom photo">
      <div class="crop-actions"><button class="btn ghost small" data-act="crop-centre">Centre face</button>
      <button class="btn ghost small" data-act="photo-choose">Choose another</button></div>
      <div class="crop-preview" aria-hidden="true">
        <span class="crop-preview-item swipe"><img src="${esc(c.url)}" alt=""></span>
        <span class="crop-preview-item likes"><img src="${esc(c.url)}" alt=""></span>
        <span class="crop-preview-item profile"><img src="${esc(c.url)}" alt=""></span>
        <span class="crop-preview-item circle"><img src="${esc(c.url)}" alt=""></span>
      </div>
      <div class="crop-preview"><span>Swipe</span><span>Likes</span><span>Profile</span><span>Circle</span></div>
      ${(c.warnings||[]).length && !c.warningsOk ? `<div class="photo-warnings" role="alert">${c.warnings.map(w=>`<p>${esc(w)}</p>`).join("")}
        <div class="crop-actions"><button class="btn ghost small" data-act="crop-zoom-in">Zoom in</button>
        <button class="btn ghost small" data-act="photo-choose">Choose another</button>
        <button class="btn ghost small" data-act="crop-use-anyway">Use anyway</button></div></div>` : ""}
      <input id="r-photo" type="file" accept="image/*,.heic,.heif,.avif,.gif,.bmp,.tif,.tiff,.jfif,.jxl,.svg" class="file-hidden" aria-label="Choose photo">
      ${c.target ? `<div class="crop-actions"><button class="btn ghost" data-act="crop-cancel">Cancel</button>
        <button class="btn primary" data-act="crop-save">Save photo</button></div>` : ""}`;
  }
  if (existingUrl) {
    return `<button type="button" class="photo-pick" data-act="photo-choose">
      <span class="photo-pick-label">Change photo</span>${photoImg(existingUrl, "", "card")}</button>
      <button class="btn ghost" data-act="photo-choose">Change photo</button>`;
  }
  return `<button type="button" class="photo-pick" data-act="photo-choose">
    <span style="font-size:34px">＋</span><span>Add your photo</span></button>`;
}
function captureFormFields() {
  if (state.view === "register") readRegFields();
  if (state.view === "edit") captureEditFields();
}
function clampCrop() {
  const c = state.crop, wrap = $("#crop-wrap"), img = $("#crop-img");
  if (!c || !wrap || !img || !c.natW || !c.natH) return;
  const wrapW = wrap.clientWidth, wrapH = wrap.clientHeight;
  const base = Math.max(wrapW / c.natW, wrapH / c.natH) * c.zoom;
  const dispW = c.natW * base, dispH = c.natH * base;
  const maxX = Math.max(0, (dispW - wrapW) / 2), maxY = Math.max(0, (dispH - wrapH) / 2);
  c.x = Math.max(-maxX, Math.min(maxX, c.x));
  c.y = Math.max(-maxY, Math.min(maxY, c.y));
  img.style.transform = `translate(-50%,-50%) translate(${c.x}px,${c.y}px)`;
}

/* Any-picture upload: flagship originals can exceed 25 MB, so accept up to
   100 MB, decode/downscale in-browser to max 2400px, then encode JPEG
   adaptively under 2 MB. The original is never uploaded: crop output is
   900x1200 JPEG, also adaptively encoded. EXIF orientation is applied and
   EXIF/location stripped. HEIC the browser cannot decode falls back to
   heic2any, lazy-loaded pinned, only for HEIC/HEIF files. */
const PHOTO_MAX_BYTES = 100*1024*1024;
const PHOTO_TARGET_BYTES = 2*1024*1024;
const PHOTO_MAX_EDGE = 2400;
const PHOTO_MAX_PIXELS = 240*1000*1000;
const HEIC2ANY_URL = "https://cdnjs.cloudflare.com/ajax/libs/heic2any/0.0.4/heic2any.min.js";
let heic2anyPromise = null;
function photoExt(file) {
  const m = /\.([a-z0-9]+)$/i.exec(file?.name || "");
  return m ? m[1].toLowerCase() : "";
}
function isHeicPhoto(file) {
  return /heic|heif/.test((file?.type || "").toLowerCase())
    || ["heic","heif","heics","heifs","hif"].includes(photoExt(file));
}
function isImagePhoto(file) {
  const type = (file?.type || "").toLowerCase();
  if (type.startsWith("image/")) return true;
  // iOS sometimes sends empty/octet-stream type with a real image name.
  return ["jpg","jpeg","png","webp","heic","heif","heics","heifs","hif","avif",
    "gif","bmp","tif","tiff","jfif","jxl","svg","ico"].includes(photoExt(file));
}
function loadHeic2any() {
  if (window.heic2any) return Promise.resolve(window.heic2any);
  if (!heic2anyPromise) heic2anyPromise = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = HEIC2ANY_URL; s.crossOrigin = "anonymous"; s.async = true;
    const timer = setTimeout(() => { s.remove(); reject(new Error("HEIC converter load timed out")); }, 30000);
    s.onload = () => { clearTimeout(timer);
      window.heic2any ? resolve(window.heic2any) : reject(new Error("HEIC converter did not start")); };
    s.onerror = () => { clearTimeout(timer); s.remove();
      heic2anyPromise = null; reject(new Error("HEIC converter could not load (network)")); };
    document.head.appendChild(s);
  });
  return heic2anyPromise;
}
/* Read dimensions from the file header (no full decode) so a 200 MP
   flagship photo can be bitmap-resized during decode instead of allocating
   a full-size RGBA buffer first. Best-effort: unknown formats return null. */
async function photoDimensions(file) {
  try {
    const buf = new Uint8Array(await file.slice(0, 1024*1024).arrayBuffer());
    const u16be = i => (buf[i] << 8) | buf[i+1];
    const u16le = i => buf[i] | (buf[i+1] << 8);
    const u32be = i => ((buf[i] << 24) | (buf[i+1] << 16) | (buf[i+2] << 8) | buf[i+3]) >>> 0;
    const u32le = i => (buf[i] | (buf[i+1] << 8) | (buf[i+2] << 16) | (buf[i+3] << 24)) >>> 0;
    const tag = (i,n) => String.fromCharCode(...buf.slice(i, i+n));
    if (buf.length >= 24 && tag(1,3) === "PNG") return { w: u32be(16), h: u32be(20) };
    if (buf.length > 10 && tag(0,3) === "GIF") return { w: u16le(6), h: u16le(8) };
    if (buf.length > 26 && tag(0,2) === "BM") return { w: Math.abs(u32le(18)|0), h: Math.abs(u32le(22)|0) };
    if (buf.length > 30 && tag(0,4) === "RIFF" && tag(8,4) === "WEBP") {
      if (tag(12,4) === "VP8X") return { w: 1 + (buf[24] | buf[25]<<8 | buf[26]<<16),
                                          h: 1 + (buf[27] | buf[28]<<8 | buf[29]<<16) };
      if (tag(12,4) === "VP8L") { const b = u32le(21);
        return { w: 1 + (b & 0x3fff), h: 1 + ((b >> 14) & 0x3fff) }; }
      if (tag(12,4) === "VP8 ") return { w: u16le(26) & 0x3fff, h: u16le(28) & 0x3fff };
    }
    if (buf[0] === 0xff && buf[1] === 0xd8) { // JPEG: scan markers for SOF
      let i = 2;
      while (i + 9 <= buf.length) {
        if (buf[i] !== 0xff) { i++; continue; }
        const marker = buf[i+1];
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4,0xc8,0xcc].includes(marker))
          return { w: u16be(i+7), h: u16be(i+5) };
        if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) { i += 2; continue; }
        i += 2 + u16be(i+2);
      }
    }
    // HEIC/HEIF/AVIF: first ispe box carries width/height.
    for (let i = 4; i + 12 < buf.length; i++) {
      if (tag(i,4) === "ispe") { const w = u32be(i+8), h = u32be(i+12);
        if (w > 0 && h > 0 && w < 100000 && h < 100000) return { w, h }; }
    }
  } catch {}
  return null;
}
function scaledPhotoSize(w, h, maxEdge = PHOTO_MAX_EDGE) {
  const scale = Math.min(1, maxEdge / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
}
async function decodeToCanvas(source) {
  const dims = source instanceof Blob ? await photoDimensions(source) : null;
  if (dims && dims.w * dims.h > PHOTO_MAX_PIXELS)
    throw new Error(`photo is ${Math.round(dims.w*dims.h/1e6)} MP, over the 240 MP safety limit`);
  const target = dims ? scaledPhotoSize(dims.w, dims.h) : null;
  // createImageBitmap with EXIF orientation first; when the header gave us
  // dimensions, ask the decoder itself to resize so huge flagship photos
  // never allocate a full-size buffer. Plain Image fallback otherwise.
  let bmp = null;
  if (window.createImageBitmap) {
    const attempts = [];
    if (target && (target.w < dims.w || target.h < dims.h))
      attempts.push({ imageOrientation: "from-image", resizeWidth: target.w,
                      resizeHeight: target.h, resizeQuality: "high" });
    attempts.push({ imageOrientation: "from-image" }, undefined);
    for (const opts of attempts) {
      try { bmp = opts ? await createImageBitmap(source, opts) : await createImageBitmap(source); break; }
      catch {}
    }
  }
  let drawable = bmp, w = bmp?.width, h = bmp?.height, url = "";
  if (!bmp) {
    url = URL.createObjectURL(source);
    const img = await new Promise((res, rej) => {
      const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url;
    }).catch(e => { URL.revokeObjectURL(url); throw e; });
    drawable = img; w = img.naturalWidth; h = img.naturalHeight;
  }
  if (!w || !h) { if (url) URL.revokeObjectURL(url); throw new Error("empty image"); }
  if (w * h > PHOTO_MAX_PIXELS) {
    if (bmp?.close) bmp.close();
    if (url) URL.revokeObjectURL(url);
    throw new Error(`photo is ${Math.round(w*h/1e6)} MP, over the 240 MP safety limit`);
  }
  const size = scaledPhotoSize(w, h);
  const canvas = document.createElement("canvas");
  canvas.width = size.w; canvas.height = size.h;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(drawable, 0, 0, canvas.width, canvas.height);
  if (bmp?.close) bmp.close();
  if (url) URL.revokeObjectURL(url);
  return canvas;
}
/* Encode JPEG under the byte target: lower quality first, then shrink the
   canvas in steps. Keeps the best (largest) result that fits. */
async function canvasToJpegUnder(canvas, targetBytes = PHOTO_TARGET_BYTES) {
  let current = canvas, best = null;
  for (let round = 0; round < 5; round++) {
    for (const q of [0.92, 0.88, 0.84, 0.80, 0.74, 0.68, 0.60, 0.52]) {
      const blob = await new Promise(res => current.toBlob(res, "image/jpeg", q));
      if (!blob) continue;
      if (!best || blob.size < best.size) best = blob;
      if (blob.size <= targetBytes) {
        if (current !== canvas) { current.width = 0; current.height = 0; }
        return blob;
      }
      if (q === 0.92 && blob.size <= targetBytes * 1.15) continue;
    }
    if (Math.max(current.width, current.height) <= 900) break;
    const next = document.createElement("canvas");
    const size = scaledPhotoSize(current.width, current.height,
      Math.max(900, Math.round(Math.max(current.width, current.height) * 0.8)));
    next.width = size.w; next.height = size.h;
    const ctx = next.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, next.width, next.height);
    ctx.drawImage(current, 0, 0, next.width, next.height);
    if (current !== canvas) { current.width = 0; current.height = 0; }
    current = next;
  }
  if (current !== canvas) { current.width = 0; current.height = 0; }
  if (!best) throw new Error("photo conversion failed");
  return best;
}
async function normalizePhotoFile(file) {
  // Returns { blob, url, img } — a JPEG under 2 MB the cropper can open.
  let canvas;
  try {
    canvas = await decodeToCanvas(file);
  } catch (nativeErr) {
    if (!isHeicPhoto(file)) throw nativeErr;
    const heic2any = await loadHeic2any();
    let converted = await heic2any({ blob: file, toType: "image/jpeg", quality: 0.88 });
    if (Array.isArray(converted)) converted = converted[0];
    if (!converted) throw new Error("HEIC conversion returned no image");
    canvas = await decodeToCanvas(converted);
  }
  const blob = await canvasToJpegUnder(canvas, 500*1024);
  canvas.width = 0; canvas.height = 0; // release the big buffer promptly
  const url = URL.createObjectURL(blob);
  const img = await new Promise((res, rej) => {
    const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url;
  }).catch(e => { URL.revokeObjectURL(url); throw e; });
  return { blob, url, img };
}
function bindCrop() {
  const file = $("#r-photo"), zoom = $("#crop-zoom"), wrap = $("#crop-wrap");
  if (file) file.onchange = async () => {
    const f = file.files[0]; if (!f) return;
    file.value = "";
    if (!isImagePhoto(f)) return toast("Choose a photo.");
    if (f.size > PHOTO_MAX_BYTES) return toast(`Photo is ${Math.ceil(f.size/1024/1024)} MB. Choose one under 100 MB.`);
    captureFormFields();
    if (isHeicPhoto(f) || f.size > 25*1024*1024) toast("Opening your photo…");
    try {
      const { blob, url, img } = await normalizePhotoFile(f);
      if (state.crop?.url && state.crop.url.startsWith("blob:")) URL.revokeObjectURL(state.crop.url);
      if (state.reg && state.view === "register") state.reg.photoFile = blob;
      const target = state.crop?.target || (state.view === "edit" ? { slot: editState.photoSlot ?? 0, replaceId: null } : null);
      state.crop = { file: blob, url, zoom: 1, x: 0, y: 0, target,
        natW: img.naturalWidth, natH: img.naturalHeight,
        warnings: await photoWarnings(img, blob, target), warningsOk: false };
      render();
    } catch (e) {
      const kind = (f.type || photoExt(f) || "unknown").replace(/^image\//, "").toUpperCase();
      console.error("[Chance photo]", { stage: "open", type: f.type, message: e?.message || e?.code });
      toast(/MP|converter|conversion/i.test(e?.message || "")
        ? `That ${kind} photo could not be opened here (${e.message}). Choose another.`
        : `That ${kind} photo could not be opened here. Choose another.`);
    }
  };
  if (zoom) zoom.oninput = () => {
    const c = state.crop, img = $("#crop-img");
    c.zoom = Number(zoom.value);
    const wide = c.natW && c.natH && (c.natW / c.natH) > 0.75;
    if (wide) { img.style.height = (100*c.zoom) + "%"; img.style.width = "auto"; }
    else { img.style.width = (100*c.zoom) + "%"; img.style.height = "auto"; }
    clampCrop();
  };
  if (wrap) {
    let drag = null; const pointers = new Map(); let pinchDist = 0, pinchZoom = 1;
    wrap.onpointerdown = e => { pointers.set(e.pointerId, {x:e.clientX,y:e.clientY});
      wrap.setPointerCapture(e.pointerId);
      if (pointers.size === 2) { const [a,b]=[...pointers.values()];
        pinchDist = Math.hypot(a.x-b.x, a.y-b.y); pinchZoom = state.crop.zoom; drag = null; }
      else drag = { x: e.clientX - state.crop.x, y: e.clientY - state.crop.y }; };
    wrap.onpointermove = e => {
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, {x:e.clientX,y:e.clientY});
      if (pointers.size === 2 && pinchDist) { const [a,b]=[...pointers.values()];
        state.crop.zoom = Math.max(1, Math.min(3, pinchZoom * Math.hypot(a.x-b.x,a.y-b.y) / pinchDist));
        const img = $("#crop-img"), wide = state.crop.natW / state.crop.natH > 0.75;
        if (img) { if (wide) { img.style.height=(100*state.crop.zoom)+"%"; img.style.width="auto"; }
          else { img.style.width=(100*state.crop.zoom)+"%"; img.style.height="auto"; } }
        const z=$("#crop-zoom"); if (z) z.value = state.crop.zoom;
        clampCrop(); return; }
      if (!drag) return;
      state.crop.x = e.clientX - drag.x; state.crop.y = e.clientY - drag.y;
      clampCrop();
    };
    wrap.onpointerup = wrap.onpointercancel = e => { pointers.delete(e.pointerId); drag = null; pinchDist = 0; };
    requestAnimationFrame(clampCrop);
  }
}
async function photoWarnings(img, file, target) {
  const warnings = [];
  if (img.naturalWidth < 600 || img.naturalHeight < 800) warnings.push("This photo is small. It may look blurry in Swipe.");
  try {
    const c = document.createElement("canvas"); c.width = 64; c.height = 64;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, 64, 64);
    const d = ctx.getImageData(0, 0, 64, 64).data;
    let sum = 0, edges = 0, prev = null;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299*d[i] + 0.587*d[i+1] + 0.114*d[i+2]; sum += lum;
      if (prev !== null) edges += Math.abs(lum - prev);
      prev = lum;
    }
    const avg = sum / (d.length / 4), edgeAvg = edges / (d.length / 4);
    if (avg < 55) warnings.push("This photo looks dark.");
    if (edgeAvg < 4) warnings.push("This photo may be blurry.");
  } catch {}
  try {
    if (window.FaceDetector) {
      const faces = await new window.FaceDetector({ fastMode: true }).detect(img);
      if (!faces.length) warnings.push("We could not see a clear face. Main photo should show your face clearly.");
      else if (faces.length > 1 && (!target || target.slot === 0)) warnings.push("This looks like a group photo. Main photo should be only you.");
      else if (faces[0].boundingBox.width < img.naturalWidth * 0.18) warnings.push("Your face looks small. Zoom in so people can see you.");
    }
  } catch {}
  if (target?.slot === 0 && warnings.length) warnings.push("Main photo: solo, clear face, good light works best.");
  return [...new Set(warnings)];
}
async function croppedBlob() {
  const c = state.crop; if (!c) return null;
  const img = await new Promise((res, rej) => {
    const i = new Image();
    if (/^https?:\/\//i.test(c.url)) i.crossOrigin = "anonymous";
    i.onload = () => res(i); i.onerror = rej; i.src = c.url;
  });
  const W = 900, H = 1200, wrap = $("#crop-wrap");
  const wrapW = wrap ? wrap.clientWidth : 300, wrapH = wrap ? wrap.clientHeight : 400;
  const base = Math.max(wrapW / img.naturalWidth, wrapH / img.naturalHeight) * c.zoom;
  const dispW = img.naturalWidth * base, dispH = img.naturalHeight * base;
  const sw = wrapW / base, sh = wrapH / base;
  let sx = (dispW/2 - wrapW/2 - c.x) / base;
  let sy = (dispH/2 - wrapH/2 - c.y) / base;
  sx = Math.max(0, Math.min(img.naturalWidth - sw, sx));
  sy = Math.max(0, Math.min(img.naturalHeight - sh, sy));
  const canvas = document.createElement("canvas"); canvas.width = W; canvas.height = H;
  canvas.getContext("2d").drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
  const blob = await canvasToJpegUnder(canvas, 500*1024);
  canvas.width = 0; canvas.height = 0;
  return blob;
}
async function cleanupUploaded() {
  if (!state.uploadedPath) return;
  const path = state.uploadedPath; state.uploadedPath = "";
  await sb.from("profile_photos").delete().eq("storage_path", path);
  await sb.storage.from("profile-photos").remove([path]);
}
async function uploadPhoto() {
  const blob = await croppedBlob();
  if (!blob) return state.reg?.photoUrl || state.profile?.avatar_url || "";
  const path = `${state.user.id}/${crypto.randomUUID()}.jpg`;
  const { error } = await sb.storage.from("profile-photos")
    .upload(path, blob, { contentType: "image/jpeg", upsert: false });
  if (error) throw error;
  state.uploadedPath = path;
  await sb.from("profile_photos").update({ is_primary: false })
    .eq("user_id", state.user.id).eq("is_primary", true);
  const { error: rowErr } = await sb.from("profile_photos").insert({
    user_id: state.user.id, storage_path: path, url: path,
    position: 0, is_primary: true,
  });
  if (rowErr) { await cleanupUploaded(); throw rowErr; }
  return path;
}
/* Save own profile without PostgREST upsert. SQL019 grants column-level
   INSERT/UPDATE on every registration field, but deliberately no SELECT
   on date_of_birth (private) or last_active_at. An upsert compiles to
   INSERT ... ON CONFLICT DO UPDATE SET x = excluded.x, and reading
   excluded.x needs SELECT privilege on x — so Create profile failed
   with "permission denied for table profiles" for new users (2026-12-27).
   Plain INSERT, then plain UPDATE on the auto-created row (23505),
   needs only the INSERT/UPDATE grants and keeps date_of_birth private.
   Same pattern as saveSwipe's user_likes fallback. */
async function saveProfileFields(fields) {
  const { error } = await sb.from("profiles").insert(fields);
  if (!error) return null;
  if (error.code !== "23505") return error;
  const { id, ...rest } = fields;
  const { error: updErr } = await sb.from("profiles")
    .update(rest).eq("id", id);
  return updErr || null;
}
async function finishRegistration(btn) {
  const r = state.reg, err = $("#r-error");
  btn.disabled = true; btn.textContent = tr("Saving…");
  let committed = false;
  try {
    const avatar = await uploadPhoto();
    const fields = {
      id: state.user.id, first_name: r.first_name, age: ageFromDob(r.date_of_birth),
      date_of_birth: r.date_of_birth, gender: r.gender, looking_for: r.looking_for,
      location: r.location, intention: r.intention, interests: r.interests,
      bio: r.bio || null, studies_work: r.studies_work || null,
      avatar_url: avatar, last_active_at: new Date().toISOString(),
    };
    const error = await saveProfileFields(fields);
    if (error) {
      if (/column|schema cache/i.test(error.message || "")) {
        state.migrationMissing = true;
        throw new Error("Chance is finishing setup. Tap Create profile again in a little while.");
      }
      throw error;
    }
    committed = true;
    if (state.crop?.url) URL.revokeObjectURL(state.crop.url);
    state.crop = null; state.uploadedPath = "";
    r.photoUrl = avatar;
    try { await loadProfile(); }
    catch { state.profile = { ...fields }; }
    state.view = "app"; state.tab = "home"; render();
    loadDeck(); loadMatches(); loadLikes(); loadGroups(); startNotifyChannel(); consumePushHash();
  } catch (e) {
    if (!committed) await cleanupUploaded();
    err.textContent = e.message || "Could not save. Try again.";
    btn.disabled = false; btn.textContent = tr("Create profile");
  }
}

/* ---------------- app frame ---------------- */
function bottomBar() {
  const item = (tab, icon, label, dot=false) =>
    `<button data-act="tab" data-tab="${tab}" class="${state.tab===tab?"on":""}" ${state.tab===tab?'aria-current="page"':""}>
       <span class="ic">${icon}</span>${label}${dot?'<span class="badge-dot"></span>':""}</button>`;
  const svg = p => `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const activeIndex = ["home","groups","matches"].indexOf(state.tab);
  return `<nav class="bottombar" style="--active-index:${activeIndex}"><span class="bottombar-indicator" aria-hidden="true"></span>${item("home",svg('<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>'),"Home")}${item("groups",svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.4 3.4-5 6.5-5s5.7 1.6 6.5 5"/><circle cx="17.5" cy="9" r="2.8"/><path d="M16 15.2c2.8.2 4.8 1.7 5.5 4.8"/>'),"Groups", state.joinRequests.length>0 || state.notifyDots.groups)}${item("matches",svg('<path d="M12 20.5C6 16.5 3 13.3 3 9.6 3 6.7 5.2 4.5 8 4.5c1.7 0 3.2.9 4 2.2.8-1.3 2.3-2.2 4-2.2 2.8 0 5 2.2 5 5.1 0 3.7-3 6.9-9 10.9z"/>'),"Matches", state.likes.length>0 || state.notifyDots.matches || state.notifyDots.likes)}</nav>`;
}
function setupBanner() {
  return state.migrationMissing
    ? `<div class="setup-banner">Chance is finishing setup. Some parts may not work yet.</div>` : "";
}
function viewApp() {
  if (state.loadError) return `<main class="screen"><div class="empty" style="padding-top:30dvh">
    <div class="big">Something broke</div><p class="note">${esc(state.loadError)}</p>
    <button class="btn primary small" data-act="retry">Try again</button></div></main>`;
  if (state.tab === "home") return viewSwipe() + bottomBar();
  if (state.tab === "groups") return viewGroups() + bottomBar();
  return viewMatches() + bottomBar();
}

const emptyIllustration = () => `<svg class="empty-illustration" viewBox="0 0 220 150" fill="none" aria-hidden="true">
  <path d="M28 128c34-8 48-28 66-28 22 0 28 18 48 18 20 0 34-14 50-22" stroke="var(--peach)" stroke-width="10" stroke-linecap="round"/>
  <path d="M52 128V72c0-24 18-42 42-42s42 18 42 42v56" stroke="var(--terra)" stroke-width="3" stroke-linecap="round"/>
  <circle cx="158" cy="42" r="17" fill="var(--peach-soft)" stroke="var(--terra)" stroke-width="3"/>
  <path d="M94 104c-14-10-24-19-24-30 0-8 6-13 13-13 5 0 9 3 11 7 2-4 6-7 11-7 7 0 13 5 13 13 0 11-10 20-24 30Z" stroke="var(--terra-deep)" stroke-width="3" stroke-linejoin="round"/>
  <path d="M94 82c-4-6-12-7-12 0s8 6 12 0c4-6 12-7 12 0s-8 6-12 0Z" stroke="var(--terra)" stroke-width="3" stroke-linecap="round"/>
</svg>`;
const skeletonCards = (count=4) => `<div class="skeleton-grid" aria-hidden="true">${Array.from({length:count},()=>'<div class="skeleton-card"><span></span><i></i><i class="short"></i></div>').join("")}</div>`;

/* ---------------- Swipe ---------------- */
async function loadDeck() {
  if (!canUseApp()) return;
  if (state.deckLoading) { state.deckReloadQueued = true; return; }
  state.deckLoading = true; state.deckError = "";
  if (state.tab === "home" && state.view === "app") render();
  try {
    let data, error;
    if (!state.migrationMissing) {
      ({ data, error } = await sb.rpc("get_discover_profiles_v2", {
        p_limit: 30, p_age_min: state.filters.ageMin || 18, p_age_max: state.filters.ageMax || 100,
        p_verified_only: state.filters.verified, p_interests: state.filters.interests,
      }));
      if (error && /function|schema cache/i.test(error.message || "")) state.migrationMissing = true;
    }
    if (state.migrationMissing) throw new Error("Chance is finishing setup. Try again later.");
    if (error) throw error;
    state.deck = data || []; state.deckIdx = 0; state.photoIdx = 0;
    await preloadDeckPhotos().catch(() => {});
  } catch (e) {
    state.deckError = e.message || "Could not load people.";
  }
  state.deckLoading = false;
  if (state.view === "app" && state.tab === "home") render();
  if (state.deckReloadQueued) { state.deckReloadQueued = false; loadDeck(); }
}
function viewSwipe() {
  const p = state.deck[state.deckIdx];
  const top = `<div class="swipe-top">
      <span class="swipe-city" title="${esc(state.profile?.location || "")}">${esc(state.profile?.location || "")}</span>
      <span class="swipe-right">
        <button class="glass-btn" data-act="open-filters">Filters${state.filters.verified||state.filters.interests.length||state.filters.ageMin||state.filters.ageMax?'<span class="badge-dot" style="position:static;display:inline-block;margin-left:7px"></span>':""}</button>
        <button class="avatar-btn" data-act="open-settings" aria-label="Settings">${thumb(state.profile,"") || esc(initials(state.profile?.first_name))}</button>
      </span></div>`;
  if (state.deckLoading) return `<main class="swipe-wrap swipe-empty-wrap">${top}
    <div class="swipe-empty"><div class="skeleton-profile" aria-hidden="true"><span></span><i></i><i class="short"></i></div>
    <div class="big">Finding people…</div></div></main>`;
  if (state.deckError) return `<main class="swipe-wrap swipe-empty-wrap">${top}
    <div class="swipe-empty">${emptyIllustration()}<div class="big">We could not load people</div>
    <p class="note">Check your connection and try again.</p>
    <button class="btn primary empty-primary" data-act="retry-deck">Try again</button></div></main>`;
  if (!p) return `<main class="swipe-wrap swipe-empty-wrap">${setupBanner()}${top}
    <div class="swipe-empty">${emptyIllustration()}<div class="big">Good things take chance.</div>
    <p class="note">You've seen everyone for now. New connections are worth waiting for.</p>
    ${snoozeActive() ? `<p class="note">You are snoozed. Chats and groups still work.</p>
      <button class="btn ghost empty-primary" data-act="snooze-wake">Wake up now</button>`
      : ""}
    ${state.likes.length
      ? `<button class="btn primary empty-primary" data-act="go-likes">Check Likes</button>`
      : `<button class="btn primary empty-primary" data-act="retry-deck">Refresh</button>`}
    </div></main>`;
  const photos = photosOf(p);
  const url = photos[Math.min(state.photoIdx, photos.length - 1)];
  return `<main class="swipe-wrap${url ? " ambient-wrap" : ""}">
    <div class="swipe-photo" id="swipe-photo" tabindex="0" role="button" aria-label="Change picture"${url ? ` data-ambient="${esc(photoSrc(url))}"` : ""}>
      ${url ? `<span class="ambient-halo" aria-hidden="true"></span><img src="${esc(photoSrc(url))}" alt="" fetchpriority="high" decoding="async"${photoAttrs(url)} data-initial="${esc(initials(p.first_name))}">`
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
/* Save a swipe. Prefer swipe_profile RPC (supabase-007): PostgREST upsert
   needs UPDATE on liker_id/liked_id, revoked by SQL005, which broke
   Like/Pass with "permission denied for table user_likes".
   If the RPC is not installed yet, insert, and on conflict update only
   is_like/like_message (the columns SQL005 grants). */
async function saveSwipe(likedId, isLike, likeMessage = null) {
  const msg = isLike ? (likeMessage || null) : null;
  const rpc = await sb.rpc("swipe_profile",
    { p_liked_id: likedId, p_is_like: isLike, p_like_message: msg });
  if (!rpc.error) return { error: null };
  const missing = rpc.error.code === "PGRST202" || rpc.error.status === 404
    || /swipe_profile|function.*does not exist|schema cache/i.test(rpc.error.message || "");
  if (!missing) return { error: rpc.error };
  const row = { liker_id: state.user.id, liked_id: likedId, is_like: isLike, like_message: msg };
  let { error } = await sb.from("user_likes").insert(row);
  if (error && error.code === "23505") {
    ({ error } = await sb.from("user_likes")
      .update({ is_like: isLike, like_message: msg })
      .eq("liker_id", state.user.id).eq("liked_id", likedId));
  }
  if (error && msg && /like_message|column/i.test(error.message || "")) {
    delete row.like_message;
    ({ error } = await sb.from("user_likes").insert(row));
    if (error && error.code === "23505") {
      ({ error } = await sb.from("user_likes").update({ is_like: isLike })
        .eq("liker_id", state.user.id).eq("liked_id", likedId));
    }
    if (!error) toast("Like sent. Text is not ready yet.");
  }
  return { error };
}
async function swipe(isLike, likeMessage = null) {
  const p = state.deck[state.deckIdx]; if (!p || state.busy.swipe) return;
  state.busy.swipe = true;
  const deckRef = state.deck;
  const { error } = await saveSwipe(p.id, isLike, likeMessage);
  state.busy.swipe = false;
  if (error) { toast(error.message || "Could not save. Try again."); return; }
  if (state.deck === deckRef && state.deck[state.deckIdx]?.id === p.id) state.deckIdx++;
  state.photoIdx = 0;
  if (state.deckIdx >= state.deck.length) loadDeck();
  else { render(); preloadDeckPhotos().catch(() => {}); }
  if (isLike) { checkMatch(p); setTimeout(() => checkMatch(p), 1400); }
}
async function swipePerson(personId, isLike, likeMessage = null) {
  const idx = state.deck.findIndex(x => x.id === personId);
  if (idx < 0) { toast("This person is no longer in Swipe."); return; }
  state.deckIdx = idx;
  return swipe(isLike, likeMessage);
}
async function checkMatch(p) {
  if (!state.user) return;
  const [a, b] = [state.user.id, p.id].sort();
  const { data } = await sb.from("matches").select("id")
    .eq("user_a", a).eq("user_b", b).maybeSingle();
  if (data) { loadMatches(); loadLikes(); }
}

/* ---------------- Groups (real, supabase-004) + Places ---------------- */
const groupEnded = g => !!(g.ends_at && new Date(g.ends_at) <= new Date());
const groupWhen = g => {
  const d = new Date(g.event_at);
  return isNaN(d) ? "Time to confirm" : d.toLocaleString(appLocale(), {
    weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Warsaw" });
};
const placesLeftText = g => g.places_left == null ? "Places open"
  : g.places_left <= 0 ? "Full" : g.places_left === 1 ? "1 place left" : `${g.places_left} places left`;
const searchMatch = (haystack, q) => { const h=normalizeSearch(haystack), nq=normalizeSearch(q).trim(); return !nq || nq.split(/\s+/).every(t => h.includes(t)); };
const hiddenGroups = () => {
  try { return new Set(JSON.parse(localStorage.getItem("chanceV2HiddenGroups") || "[]")); }
  catch { return new Set(); }
};
async function loadGroups() {
  if (!canUseApp()) return;
  if (state.groupsLoading) return state.groupsLoadPromise.then(() => loadGroups());
  state.groupsLoading = true;
  state.groupsLoadPromise = (async () => {
    const { data, error } = await sb.rpc("get_groups");
    if (error) {
      if (/function|schema cache|does not exist/i.test(error.message || "")) {
        state.groupsSetupMissing = true; state.groups = [];
      } else state.groupsError = error.message || "Could not load groups.";
    } else {
      state.groupsSetupMissing = false; state.groupsError = "";
      state.groups = data || [];
      await loadJoinRequests();
    }
  })();
  try { await state.groupsLoadPromise; } finally { state.groupsLoading = false; }
  const typing = ["group-search","place-search"].includes(document.activeElement?.id);
  if (state.view === "app" && state.tab === "groups" && !typing) render();
}
async function loadJoinRequests() {
  const adminIds = state.groups
    .filter(g => g.my_role === "admin" && g.my_status === "joined").map(g => g.id);
  if (!adminIds.length) { state.joinRequests = []; return; }
  const { data: reqs, error: reqErr } = await sb.from("group_members")
    .select("group_id,user_id,joined_at")
    .in("group_id", adminIds).eq("status", "requested")
    .order("joined_at", { ascending: true });
  if (reqErr) { state.joinRequestsError = reqErr.message || "Could not load join requests."; return; }
  state.joinRequestsError = "";
  if (!reqs?.length) { state.joinRequests = []; return; }
  const cols = state.migrationMissing ? PROFILE_COLS_OLD : PROFILE_COLS;
  const { data: people, error: peopleErr } = await sb.from("profiles").select(cols)
    .in("id", reqs.map(r => r.user_id));
  if (peopleErr) state.joinRequestsError = peopleErr.message || "Could not load join requests.";
  const byId = Object.fromEntries((people || []).map(x => [x.id, x]));
  const gById = Object.fromEntries(state.groups.map(g => [g.id, g]));
  state.joinRequests = reqs.filter(r => gById[r.group_id]).map(r => ({
    group: gById[r.group_id],
    person: byId[r.user_id] || { id: r.user_id, first_name: "Member", age: "", location: "", interests: [] },
  }));
}
function groupsSetupBanner() {
  return state.groupsSetupMissing
    ? `<div class="setup-banner">Real groups are finishing setup. Examples below for now.</div>` : "";
}
function datePanel() {
  const days = [["all","All dates"],["today","Today"],["tomorrow","Tomorrow"]];
  for (let i = 2; i < 7; i++) {
    const d = new Date(); d.setDate(d.getDate() + i);
    days.push([d.toDateString(), d.toLocaleDateString(appLocale(), { weekday: "short", day: "numeric", timeZone: "Europe/Warsaw" })]);
  }
  return `<div class="date-panel">${days.map(([v,label]) =>
    `<button class="chip${state.groupDate===v?" on":""}" data-act="group-date" data-value="${esc(v)}">${label}</button>`).join("")}</div>`;
}
function groupDateMatch(g) {
  if (state.groupDate === "all") return true;
  const start=new Date(g.event_at), end=g.ends_at?new Date(g.ends_at):start, day=new Date();
  if (state.groupDate === "tomorrow") day.setDate(day.getDate()+1);
  else if (state.groupDate !== "today") { const d=new Date(state.groupDate); if(!isNaN(d)) day.setTime(d.getTime()); }
  const dayStart=new Date(day.getFullYear(),day.getMonth(),day.getDate());
  const dayEnd=new Date(dayStart); dayEnd.setDate(dayEnd.getDate()+1);
  return start < dayEnd && end > dayStart;
}
function groupCard(g) {
  const ended = groupEnded(g);
  const left = ended ? "Ended"
    : g.my_status === "joined" ? (g.my_role === "admin" ? "You are admin" : "Joined")
    : g.my_status === "requested" ? "Requested"
    : g.my_status === "declined" ? "Declined"
    : placesLeftText(g);
  return `<div class="card group-card">
    <button class="group-open-main" data-act="group-open" data-id="${esc(g.id)}" aria-label="${esc(g.name)}">
    <span class="group-ic">${esc(initials(g.name))}</span>
    <span class="group-main"><b>${esc(g.name)}</b>
      <span class="row-sub">${esc(g.purpose)} · ${esc(g.area)}</span>
      <span class="row-sub">${groupWhen(g)} · ${g.visibility === "open" ? "Open" : "Private"}</span>
      <span class="tag${ended || left === "Full" ? " tag-dim" : ""}">${left}</span></span></button>
    ${g.my_status !== "joined" && !ended && (g.places_left == null || g.places_left > 0) && g.my_status !== "requested" && g.my_status !== "declined" && g.my_status !== "blocked"
      ? `<button class="btn primary small group-join" data-act="group-join" data-id="${esc(g.id)}" aria-label="${g.visibility === "open" ? "Join" : "Request to join"} ${esc(g.name)}">${g.visibility === "open" ? "Join" : "Request"}</button>` : ""}
    <button class="icon-btn group-menu-btn" data-act="group-menu" data-id="${esc(g.id)}" aria-label="Group options">⋯</button>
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
function purposeMatches(interests, purpose) {
  const synonyms = { Drinks:["Tea","Coffee"], Music:["Live music"], Walks:["Hiking","Nature"], Food:["Cooking","Street food"] };
  return interests.includes(purpose) || (synonyms[purpose] || []).some(x => interests.includes(x));
}
function viewGroups() {
  const tabs = `<div class="subtabs">
    <button data-act="groups-tab" data-tab="explore" class="${state.groupsTab==="explore"?"on":""}" ${state.groupsTab==="explore"?'aria-current="page"':""}>Explore</button>
    <button data-act="groups-tab" data-tab="mine" class="${state.groupsTab==="mine"?"on":""}" ${state.groupsTab==="mine"?'aria-current="page"':""}>My groups${state.joinRequests.length || state.notifyDots.groups ? '<span class="badge-dot"></span>' : ""}</button>
    <button data-act="groups-tab" data-tab="places" class="${state.groupsTab==="places"?"on":""}" ${state.groupsTab==="places"?'aria-current="page"':""}>Places</button></div>`;
  const head = `<main class="screen"><div class="topbar">${logo(true)}
    <button class="avatar-btn" data-act="open-settings" aria-label="Settings">${thumb(state.profile,"")}</button></div>${tabs}`;
  if (state.groupsTab === "places") {
    if (!PLACES.length) {
      if (placesLoadError) return `${head}<div class="empty"><div class="big">Places could not load</div><p class="note">Check connection, then try again.</p><button class="btn primary small" data-act="places-retry">Try again</button></div></main>`;
      ensurePlaces().catch(() => {});
      return `${head}<div class="searchbar"><input id="place-search" placeholder="Football, gaming, shopping…" value="${esc(state.placeQuery)}" aria-label="Search places"></div>${skeletonCards(4)}</main>`;
    }
    const saved = savedPlaces();
    const list = filteredPlaces();
    ensurePlacePhotos(list);
    const filtersOn = state.placeKinds.length || state.placeVibes.length || (state.placeBudget && state.placeBudget !== "any") || (state.placeDistance && state.placeDistance !== "any") || (state.placeWhen && state.placeWhen !== "any") || (state.placeDuration && state.placeDuration !== "any");
    return `${head}
      <div class="searchbar"><input id="place-search" type="search" placeholder="Football, gaming, shopping…" value="${esc(state.placeQuery)}" aria-label="Search places" autocomplete="off" enterkeyhint="search">
      ${state.placeQuery ? `<button class="icon-btn" data-act="place-clear" aria-label="Clear search">✕</button>` : ""}
      <button class="btn ghost small" data-act="place-filters">Filters ⌄${filtersOn?'<span class="badge-dot" style="position:static"></span>':""}</button>
      <button class="btn ${state.placeSavedOnly ? "primary" : "ghost"} small" data-act="place-saved-toggle" aria-pressed="${state.placeSavedOnly}">Saved</button></div>
      <p class="note places-area">Warsaw area</p>
      ${list.length ? `<div class="grid2 places-grid">${list.map(p => `
        <div class="card place-card">
          <button class="place-open" data-act="place" data-name="${esc(p.name)}" aria-label="${esc(p.name)} — tap for details">
          <span class="place-art">${placePhoto(p.name) ? `<img src="${esc(placePhoto(p.name))}" alt="${esc(p.alt || p.name)}" loading="lazy">` : ""}<span class="place-art-name">${esc(p.name)}</span></span>
          <span class="place-body"><span class="tag">${esc(p.kind)}</span>
          <span>${esc(p.area)} · about ${esc(p.distance)} km · ${esc(placeBudgetLabel(p.budget))}</span></span></button>
          <span class="place-card-actions">
            <button class="btn ghost small" data-act="place-save" data-name="${esc(p.name)}" aria-pressed="${saved.includes(p.name)}" aria-label="${saved.includes(p.name)?"Remove":"Save"} ${esc(p.name)}">${saved.includes(p.name)?"Saved":"Save"}</button>
            <button class="btn primary small" data-act="place-send-open" data-name="${esc(p.name)}" aria-label="Send ${esc(p.name)} to someone">Send to…</button>
          </span></div>`).join("")}</div>`
      : `<div class="empty"><div class="big">${state.placeSavedOnly && !saved.length ? "No saved places yet" : "No places found"}</div><p class="note">${state.placeSavedOnly && !saved.length ? "Tap Save on a place." : "Try another word, or clear search and filters."}</p><button class="btn ghost small" data-act="place-clear-all">Clear all</button></div>`}
</main>`;
  }
  const intro = `<div class="groups-intro"><div>
      <h2 class="page" style="margin:0">${state.groupsTab==="mine"?"My groups":"Explore"}</h2></div>
      <button class="btn ghost small" data-act="group-new">+ New group</button></div>
    ${groupsSetupBanner()}`;
  if (state.groupsSetupMissing && state.groupsTab === "explore") return `${head}${intro}${exampleGroupsHtml()}</main>`;
  if (state.groupsSetupMissing) return `${head}${intro}<div class="empty"><div class="big">No real groups yet</div></div></main>`;
  if (state.groupsLoading && !state.groups.length)
    return `${head}${intro}${skeletonCards(4)}</main>`;
  if (state.groupsError)
    return `${head}${intro}<div class="empty"><div class="big">Could not load groups</div>
      <p class="note">${esc(state.groupsError)}</p>
      <button class="btn primary small" data-act="groups-retry">Try again</button></div></main>`;
  if (state.groupsTab === "mine") {
    const hiddenIds = hiddenGroups();
    const mine = state.groups.filter(g => g.my_status === "joined" && !hiddenIds.has(g.id));
    const active = mine.filter(g => !groupEnded(g)), ended = mine.filter(groupEnded);
    const requests = state.joinRequests.length ? `
      <div class="group-label">Join requests — you are admin</div>
      ${state.joinRequests.map(r => `<div class="card request-card">
        <div class="row-item" style="cursor:default;padding:0">${thumb(r.person)}
        <span class="row-main"><span class="row-name">${esc(r.person.first_name)}, ${esc(r.person.age)}
          ${r.person.verified ? '<span class="verified">✓</span>' : ""}</span>
        <span class="row-sub">${esc(r.group.name)}</span></span></div>
        <div class="request-actions">
        <button class="btn ghost" data-act="request-decline" data-group-id="${esc(r.group.id)}" data-user-id="${esc(r.person.id)}">Decline</button>
        <button class="btn primary" data-act="request-approve" data-group-id="${esc(r.group.id)}" data-user-id="${esc(r.person.id)}">Approve</button></div>
      </div>`).join("")}` : "";
    const pending = state.groups.filter(g => ["requested","declined"].includes(g.my_status) && !groupEnded(g) && !hiddenIds.has(g.id));
    const hiddenList = state.groups.filter(g => hiddenGroups().has(g.id));
    return `${head}${intro}
      ${state.joinRequestsError ? `<p class="error">${esc(state.joinRequestsError)}</p>` : ""}${requests}
      ${active.length ? `<div class="grid2 groups-grid">${active.map(groupCard).join("")}</div>`
        : `<div class="empty">${emptyIllustration()}<div class="big">Your people are out there</div>
           <p class="note">Join a group around something you already love, or start one.</p></div>`}
      ${pending.length ? `<div class="group-label" style="margin-top:20px">Requests</div>
        <div class="grid2 groups-grid">${pending.map(groupCard).join("")}</div>` : ""}
      ${hiddenList.length ? `<div class="group-label" style="margin-top:20px">Hidden</div>
        <div class="grid2 groups-grid">${hiddenList.map(groupCard).join("")}</div>` : ""}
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
    .filter(g => searchMatch([g.name, g.purpose, g.area].join(" ").toLowerCase(), q))
    .sort((a,b) => (purposeMatches(mine,b.purpose) - purposeMatches(mine,a.purpose))
      || new Date(a.event_at) - new Date(b.event_at));
  const filtered = !!(q || state.groupDate !== "all");
  return `${head}${intro}
    <div class="searchbar"><input id="group-search" placeholder="Search groups" value="${esc(state.groupQuery)}">
    ${state.groupQuery ? `<button class="icon-btn" data-act="group-clear-search" aria-label="Clear search">✕</button>` : ""}</div>
    ${datePanel()}
    ${list.length ? `<div class="grid2 groups-grid">${list.map(groupCard).join("")}</div>`
      : `<div class="empty">${emptyIllustration()}<div class="big">${filtered ? "Nothing matches that yet" : "Start something good"}</div>
         <p class="note">${filtered ? "Try another search or date." : "A walk, coffee, football — small plans make real connections."}</p>
         ${filtered ? "" : `<button class="btn primary small" data-act="group-new">+ New group</button>`}</div>`}
  </main>`;
}
async function openGroup(id) {
  const g = state.groups.find(x => x.id === id); if (!g) return;
  if (g.my_status === "joined") return openGroupChat(g);
  const hidden = hiddenGroups().has(g.id);
  openSheet(`<h3>${esc(g.name)}</h3>
    <p class="note" style="text-align:left">${esc(g.purpose)} · ${esc(g.area)} · ${groupWhen(g)} · ${g.visibility === "open" ? "Open" : "Private"} · ${placesLeftText(g)}</p>
    ${g.my_status === "requested" ? `<p class="note" style="text-align:left">Request sent. Admin decides.</p>
      <button class="btn ghost" data-act="group-cancel-request" data-id="${esc(g.id)}">Cancel request</button>` : ""}
    ${g.my_status === "declined" ? `<p class="note" style="text-align:left">Admin declined this request.</p>` : ""}
    ${!groupEnded(g) && (g.places_left == null || g.places_left > 0) && g.my_status !== "requested" && g.my_status !== "declined" && g.my_status !== "blocked"
      ? `<button class="btn primary" data-act="group-join" data-id="${esc(g.id)}">${g.visibility === "open" ? "Join group" : "Request to join"}</button>` : ""}
    ${hidden ? `<button class="btn ghost" data-act="group-unhide" data-id="${esc(g.id)}">Unhide group</button>` : ""}
    <button class="btn ghost" data-act="sheet-close">Close</button>`);
}
async function joinGroup(id) {
  const g = state.groups.find(x => x.id === id); if (!g) return;
  closeSheet();
  if (groupEnded(g)) return toast("This group ended.");
  if (g.my_status === "requested") return toast("Request sent. Admin decides.");
  if (g.my_status === "declined") return toast("Admin declined this request.");
  if (g.places_left != null && g.places_left <= 0) return toast("Group is full.");
  const { data, error } = await sb.rpc("join_group", { p_group_id: id });
  if (error) return toast(/full/i.test(error.message) ? "Group is full." : error.message || "Could not join.");
  await loadGroups();
  const fresh = state.groups.find(x => x.id === id);
  if (data === "joined" && fresh) { toast(`Joined ${fresh.name}`); openGroupChat(fresh); }
  else if (data === "declined") { toast("Admin declined this request."); render(); }
  else { toast("Request sent. Admin decides."); render(); }
}
async function openGroupChat(g) {
  if (state.groupChannel && sb) { sb.removeChannel(state.groupChannel); state.groupChannel=null; }
  cleanupVoice(); state.chatDraft = ""; state.groupChat = g; state.view = "group-chat";
  state.groupMessages = []; state.groupMembers = [];
  state.groupHasOlder = false; state.groupLoadingOlder = false; state.groupChatError = "";
  render();
  let subscribedOnce = false;
  const channel = sb.channel("chance-v2-group-" + g.id)
    .on("postgres_changes",
      { event: "INSERT", schema: "public", table: "group_messages", filter: `group_id=eq.${g.id}` },
      payload => {
        if (payload.new.group_id === g.id && state.groupChat?.id === g.id
            && !state.blockedIds.has(payload.new.sender_id)) {
          state.groupMessages = mergeMsgs(state.groupMessages, [payload.new]);
          if (state.view === "group-chat") render();
        }
      })
    .on("postgres_changes",
      { event: "DELETE", schema: "public", table: "group_messages", filter: `group_id=eq.${g.id}` },
      payload => {
        state.groupMessages = state.groupMessages.filter(m => m.id !== payload.old.id);
        if (state.view === "group-chat") render();
      });
  state.groupChannel = channel;
  channel.subscribe(status => {
    if (state.groupChannel !== channel) return;
    if (status === "SUBSCRIBED") {
      if (subscribedOnce || state.groupChatError) resyncGroup(g);
      subscribedOnce = true;
    } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") resyncGroup(g);
  });
  const [, { data: members }] = await Promise.all([
    resyncGroup(g, true),
    sb.from("group_members").select("user_id,role,status")
      .eq("group_id", g.id).eq("status", "joined"),
  ]);
  if (state.groupChat !== g || state.view !== "group-chat") return;
  if (members?.length) {
    const cols = state.migrationMissing ? PROFILE_COLS_OLD : PROFILE_COLS;
    const { data: people } = await sb.from("profiles").select(cols)
      .in("id", members.map(m => m.user_id));
    const byId = Object.fromEntries((people || []).map(x => [x.id, x]));
    // Full profile photos for member profile sheets (SQL019 RLS:
    // shared joined group may view). Avatar fallback if query fails.
    const { data: photoRows } = await sb.from("profile_photos")
      .select("user_id,storage_path,url,position,is_primary,slot")
      .in("user_id", members.map(m => m.user_id))
      .order("position").order("created_at");
    [...(photoRows || [])].sort((a,b) => (b.is_primary - a.is_primary) || ((a.slot ?? a.position ?? 9) - (b.slot ?? b.position ?? 9))).forEach(row => {
      const person = byId[row.user_id], value = row.storage_path || row.url;
      if (!person || !value) return;
      person.photos = person.photos || [];
      if (!person.photos.includes(value) && person.photos.length < 6) person.photos.push(value);
    });
    state.groupMembers = members.map(m => ({ ...m, person: byId[m.user_id] }))
      .filter(m => m.person);
    preloadPhotos(state.groupMembers.map(m => photosOf(m.person)[0]), "low", "thumb").catch(() => {});
    preloadPhotos(state.groupMembers.map(m => photosOf(m.person)[0]), "low", "hero").catch(() => {});
  }
  render(); scrollChat();
}
function groupMemberName(id) {
  if (id === state.user.id) return "You";
  return state.groupMembers.find(m => m.user_id === id)?.person?.first_name || "Member";
}
function dateSeparator(iso, prevIso) {
  const d = new Date(iso);
  if (prevIso && d.toDateString() === new Date(prevIso).toDateString()) return "";
  const today = new Date(), yesterday = new Date(); yesterday.setDate(today.getDate() - 1);
  const label = d.toDateString() === today.toDateString() ? "Today"
    : d.toDateString() === yesterday.toDateString() ? "Yesterday"
    : d.toLocaleDateString(appLocale(), { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Warsaw" });
  return `<div class="chat-date">${label}</div>`;
}
function placeBubbleInner(name) {
  if (!PLACES.length) ensurePlaces().then(() => { const p=placeByName(name); if(p) ensurePlacePhotos([p]); }).catch(()=>{});
  const place = PLACES.find(x => x.name === name);
  if (!place) return "";
  const photo = placePhoto(place.name);
  return `${photo ? `<img class="bubble-place-img" src="${esc(photo)}" alt="">` : ""}
    <b>${esc(place.name)}</b><span class="bubble-tap">${esc(place.kind)} · ${esc(place.area)} · Tap to see ›</span>`;
}
function viewGroupChat() {
  const g = state.groupChat, ended = groupEnded(g);
  const msgs = state.groupMessages.filter(m => !state.blockedIds.has(m.sender_id));
  let prev = null;
  const msgsHtml = msgs.map(m => {
    const sep = dateSeparator(m.created_at, prev); prev = m.created_at;
    const knownPlace = m.kind === "place" && PLACES.some(x => x.name === m.place_name);
    if (m.kind === "place" && !PLACES.length) ensurePlaces().then(()=>{const p=placeByName(m.place_name); if(p) ensurePlacePhotos([p]); if(state.view==="group-chat") render();}).catch(()=>{});
    return `${sep}<div class="bubble ${m.sender_id===state.user.id?"me":"them"}${knownPlace?" place-bubble":""}${m.kind==="voice"?" voice-bubble":""}"
      data-msg-id="${esc(m.id)}" data-sender="${esc(m.sender_id)}" ${knownPlace ? `tabindex="0" data-act="place" data-name="${esc(m.place_name)}"` : ""}>
      ${m.sender_id!==state.user.id ? (() => { const sender = state.groupMembers.find(x => x.user_id === m.sender_id)?.person;
        return sender ? `<button class="bubble-sender" data-act="group-member" data-id="${esc(m.sender_id)}" aria-label="${esc(sender.first_name)}">${thumb(sender, "thumb bubble-thumb")}<b class="bubble-name">${esc(sender.first_name)}</b></button>`
          : `<b class="bubble-name">${esc(groupMemberName(m.sender_id))}</b>`; })() : ""}
      ${knownPlace ? placeBubbleInner(m.place_name) : m.kind==="voice" ? voiceBubbleInner(m) : esc(m.body)}
      <time>${new Date(m.created_at).toLocaleTimeString(appLocale(), {hour:"2-digit",minute:"2-digit",timeZone:"Europe/Warsaw"})}</time></div>`;
  }).join("");
  return `<main class="chat">
    <header class="chat-head">
      <button class="icon-btn" data-act="group-chat-back" aria-label="Back">←</button>
      <button class="row-item" style="flex:1;padding:0;min-height:52px" data-act="group-info">
        <span class="group-ic">${esc(initials(g.name))}</span>
        <span class="row-main"><span class="row-name">${esc(g.name)}</span>
        <span class="row-sub">${state.groupMembers.length ? `${state.groupMembers.length} members · ` : ""}${groupWhen(g)}</span></span></button>
      <button class="icon-btn" data-act="group-chat-menu" aria-label="Group options">⋯</button>
    </header>
    <div class="chat-msgs" id="chat-msgs">
      ${state.groupChatError ? `<div class="empty"><div class="big">Could not load messages</div><p class="note">${esc(state.groupChatError)}</p></div>`
        : msgs.length || state.groupHasOlder ? loadOlderHtml(true) + msgsHtml : `<div class="empty"><div class="big">Say hello</div></div>`}
    </div>
    ${ended ? `<div class="composer ended-composer"><p class="note" style="flex:1">This group ended.</p></div>`
    : composerHtml(true)}</main>`;
}
async function sendGroupMessage() {
  const groupRef = state.groupChat;
  const input = $("#chat-input"), body = input.value.trim();
  if (!body) return;
  input.value = "";
  const { data, error } = await sb.from("group_messages")
    .insert({ group_id: groupRef.id, sender_id: state.user.id, kind: "text", body })
    .select("id,group_id,sender_id,kind,body,place_name,place_kind,place_area,place_vibe,created_at").single();
  if (error) { toast("Message not sent. Try again."); if (input.isConnected && !input.value) input.value = body; return; }
  if (state.groupChat === groupRef && !state.groupMessages.some(m => m.id === data.id)) { state.groupMessages.push(data); state.groupMessages.sort((a,b)=>new Date(a.created_at)-new Date(b.created_at)); render(); scrollChat(); }
}
function groupInfoSheet() {
  const g = state.groupChat;
  const iAmAdmin = g.my_role === "admin" && g.my_status === "joined";
  openSheet(`<h3>${esc(g.name)}</h3>
    <p class="note" style="text-align:left">${esc(g.purpose)} · ${esc(g.area)} · ${groupWhen(g)} · ${g.visibility === "open" ? "Open" : "Private"}${groupEnded(g) ? " · Ended" : ` · ${placesLeftText(g)}`}</p>
    <div class="group-label">Members</div>
    ${state.groupMembers.map(m => `<div class="member-row">
      <button class="row-item" data-act="group-member" data-id="${esc(m.user_id)}">${thumb(m.person)}
      <span class="row-main"><span class="row-name">${esc(m.person.first_name)}, ${esc(m.person.age)}
      ${m.person.verified ? '<span class="verified">✓</span>' : ""}</span>
      <span class="row-sub">${m.role === "admin" ? "Admin" : esc(m.person.location || "")}</span></span></button>
      ${iAmAdmin && m.user_id !== state.user.id ? `<button class="btn ghost small" data-act="group-remove-member" data-id="${esc(m.user_id)}">Remove</button>` : ""}
      </div>`).join("")
      || `<p class="note" style="text-align:left">No members loaded.</p>`}
    <button class="btn ghost" data-act="sheet-close">Close</button>`);
}
function groupMenuSheet(g, inChat=false) {
  const admin = g.my_role === "admin" && g.my_status === "joined";
  const joined = g.my_status === "joined";
  const hidden = hiddenGroups().has(g.id);
  openSheet(`<h3>${esc(g.name)}</h3>
    ${inChat ? `<button class="menu-row" data-act="group-clear" data-id="${esc(g.id)}">Delete chat history</button>` : ""}
    ${joined && !admin ? `<button class="menu-row danger" data-act="group-leave" data-id="${esc(g.id)}">Leave group</button>` : ""}
    ${admin ? `<button class="menu-row danger" data-act="group-delete" data-id="${esc(g.id)}">Delete group</button>` : ""}
    ${g.my_status === "requested" ? `<button class="menu-row" data-act="group-cancel-request" data-id="${esc(g.id)}">Cancel request</button>` : ""}
    ${!joined && !hidden ? `<button class="menu-row" data-act="group-hide" data-id="${esc(g.id)}">Hide this group</button>` : ""}
    ${hidden ? `<button class="menu-row" data-act="group-unhide" data-id="${esc(g.id)}">Unhide group</button>` : ""}
    <button class="menu-row" data-act="group-report" data-id="${esc(g.id)}">Report spam</button>
    <button class="btn ghost" data-act="sheet-close">Cancel</button>`);
}
const GROUP_DURATIONS = [["1 hour",1],["2 hours",2],["3 hours",3],["All evening",5]];
function localDateValue(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}
function updateCreateGroupBtn() {
  const btn = $("#group-create-btn"); if (!btn) return;
  const date = $("#g-date")?.value, time = $("#g-time")?.value;
  const eventAt = date && time ? new Date(`${date}T${time}`) : null;
  btn.disabled = !(($("#g-name")?.value.trim().length || 0) >= 2 && editState.g_purpose &&
    ($("#g-area")?.value.trim().length || 0) >= 2 && editState.g_visibility &&
    eventAt && !isNaN(eventAt) && eventAt > new Date() && editState.g_duration &&
    editState.g_capacity >= 2 && editState.g_capacity <= 100);
}
function newGroupSheet() {
  if (state.groupsSetupMissing)
    return toast("Real groups are not ready yet. Try again later.");
  delete editState.g_purpose; delete editState.g_visibility; delete editState.g_duration;
  editState.g_capacity = 6;
  openSheet(`<div class="sheet-scroll"><h3>New group</h3>
    <label class="field">Name<input id="g-name" maxlength="60" placeholder="Group name"></label>
    <div class="group-label">Purpose</div>${chipRow("g_purpose", GROUP_PURPOSES, "")}
    <div class="form-2col">
      <label class="field">Event date<input id="g-date" type="date" min="${localDateValue()}"></label>
      <label class="field">Time<input id="g-time" type="time"></label>
    </div>
    <div class="group-label">Duration</div>${chipRow("g_duration", GROUP_DURATIONS.map(d=>d[0]), "")}
    <label class="field">Where<input id="g-area" maxlength="80" placeholder="Area only, no exact address"></label>
    <div class="group-label">Max people</div>
    <div class="stepper">
      <button class="icon-btn" data-act="capacity-minus" aria-label="Fewer people">−</button>
      <b><span id="g-capacity-value">6</span> people</b>
      <button class="icon-btn" data-act="capacity-plus" aria-label="More people">＋</button>
    </div>
    <div class="group-label">Who can join?</div>${chipRow("g_visibility", ["Open","Private"], "")}
    <p class="error" id="g-error"></p></div>
    <div class="sheet-foot">
      <button class="btn ghost" data-act="sheet-close">Cancel</button>
      <button class="btn primary" id="group-create-btn" data-act="group-create" disabled>Create group</button>
    </div>`);
  ["g-name","g-area","g-date","g-time"].forEach(id =>
    document.getElementById(id)?.addEventListener("input", updateCreateGroupBtn));
  updateCreateGroupBtn();
}
async function createGroup(btn) {
  const err = $("#g-error");
  const name = $("#g-name").value.trim(), area = $("#g-area").value.trim();
  const date = $("#g-date").value, time = $("#g-time").value;
  const capacity = Math.floor(Number(editState.g_capacity));
  if (name.length < 2) return err.textContent = "Write a group name.";
  if (!editState.g_purpose) return err.textContent = "Choose a purpose.";
  if (!date || !time) return err.textContent = "Pick date and time.";
  if (!editState.g_duration) return err.textContent = "Choose duration.";
  if (area.length < 2) return err.textContent = "Write where.";
  if (!capacity || capacity < 2 || capacity > 100) return err.textContent = "Max people: 2 to 100.";
  if (!editState.g_visibility) return err.textContent = "Choose Open or Private.";
  const eventAt = new Date(`${date}T${time}`);
  if (isNaN(eventAt) || eventAt <= new Date())
    return err.textContent = "Pick a future date and time.";
  const hours = GROUP_DURATIONS.find(d => d[0] === editState.g_duration)[1];
  const endsAt = new Date(eventAt.getTime() + hours * 3600e3);
  btn.disabled = true;
  const { data, error } = await sb.rpc("create_group", {
    p_name: name, p_purpose: editState.g_purpose, p_area: area,
    p_visibility: editState.g_visibility.toLowerCase(),
    p_event_at: eventAt.toISOString(),
    p_ends_at: endsAt.toISOString(),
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
async function decideRequest(groupId, userId, approve) {
  const r = state.joinRequests.find(x => x.group.id === groupId && x.person.id === userId);
  if (!r) return;
  const { error } = await sb.rpc("decide_join_request", {
    p_group_id: groupId, p_user_id: userId, p_approve: approve });
  if (error) return toast(/full/i.test(error.message) ? "Group is full." : error.message);
  toast(approve ? `${r.person.first_name} approved` : `${r.person.first_name} declined`);
  await loadGroups(); render();
}
function placePickerHtml(act) {
  const picks = PLACE_PICKS.map(placeByName).filter(Boolean);
  ensurePlacePhotos(picks);
  return `<div class="sheet-scroll"><h3>Date place</h3>
    <div class="searchbar"><input id="picker-search" type="search" placeholder="Football, gaming, shopping…" aria-label="Search places" autocomplete="off"></div>
    <div id="picker-list">${picks.map(p => pickerRowHtml(act,p)).join("")}</div>
    <p class="note" id="picker-empty" hidden>No places found</p></div>
    <div class="sheet-foot"><button class="btn ghost" data-act="sheet-close">Cancel</button></div>`;
}
function pickerRowHtml(act,p) {
  return `<button class="menu-row picker-row" data-act="${act}" data-name="${esc(p.name)}">
      ${placePhoto(p.name) ? `<img class="picker-thumb" src="${esc(placePhoto(p.name))}" alt="">` : `<span class="picker-thumb picker-thumb-empty"></span>`}
      <span style="flex:1">${esc(p.name)}</span><span class="row-sub">${esc(p.kind)} · ${esc(p.area)}</span></button>`;
}
function bindPlacePicker(act) {
  const input = $("#picker-search"); if (!input) return;
  input.oninput = () => {
    const q = input.value.trim();
    const list = q ? PLACES.filter(p => searchMatch(placeSearchText(p), q)) : PLACE_PICKS.map(placeByName).filter(Boolean);
    ensurePlacePhotos(list.slice(0,40));
    $("#picker-list").innerHTML = list.map(p => pickerRowHtml(act,p)).join("");
    $("#picker-empty").hidden = list.length > 0;
  };
}
async function openPlacePicker(act) {
  openSheet(`<div class="sheet-scroll"><h3>Date place</h3>${skeletonCards(3)}</div>`);
  try { await ensurePlaces(); } catch { closeSheet(); return toast("Places could not load. Try again."); }
  openSheet(placePickerHtml(act));
  bindPlacePicker(act);
}
function groupPlacePicker() { openPlacePicker("group-place-send"); }
async function sendPlaceToGroup(groupId, name) {
  const p = PLACES.find(x => x.name === name); if (!p) return;
  const { error } = await sb.rpc("send_group_place", {
    p_group_id: groupId, p_name: p.name, p_kind: p.kind, p_area: p.area, p_vibe: (p.tags||[])[0] || p.kind });
  if (error) return toast(error.message || "Not sent.");
  closeSheet();
  const g = state.groups.find(x => x.id === groupId);
  toast(`Sent to ${g ? g.name : "group"}`);
  if (state.view === "group-chat" && state.groupChat?.id === groupId) openGroupChat(state.groupChat);
}

/* ---------------- Matches / Likes ---------------- */
async function loadMatches() {
  if (!canUseApp()) return;
  const uid = state.user.id; state.matchesLoading = true;
  const { data: rows, error } = await sb.from("matches")
    .select("id,user_a,user_b,created_at")
    .or(`user_a.eq.${state.user.id},user_b.eq.${state.user.id}`)
    .order("created_at", { ascending: false });
  if (error) {
    state.matchesError = error.message || "Could not load chats.";
    if (state.view === "app" && state.tab === "matches") render();
    return;
  }
  state.matchesError = "";
  const byOther = new Map();
  for (const m of rows || []) {
    const other = m.user_a === state.user.id ? m.user_b : m.user_a;
    if (!byOther.has(other)) byOther.set(other, { ...m, otherId: other, matchIds: [] });
    byOther.get(other).matchIds.push(m.id);
  }
  const unique = [...byOther.values()];
  if (!unique.length) { state.matches = []; if (state.view==="app"&&state.tab==="matches") render(); return; }
  const cols = state.migrationMissing ? PROFILE_COLS_OLD : PROFILE_COLS;
  const { data: people, error: peopleErr } = await sb.from("profiles").select(cols)
    .in("id", unique.map(m => m.otherId));
  if (peopleErr) state.matchesError = peopleErr.message || "Could not load chats.";
  const byId = Object.fromEntries((people || []).map(p => [p.id, p]));
  const allIds = unique.flatMap(m => m.matchIds);
  let { data: msgs, error: msgErr } = await sb.from("messages")
    .select("id,match_id,body,message_type,created_at,sender_id")
    .in("match_id", allIds)
    .order("created_at", { ascending: false }).limit(1000);
  if (msgErr && /column|schema cache/i.test(msgErr.message || "")) {
    ({ data: msgs, error: msgErr } = await sb.from("messages")
      .select("id,match_id,body,created_at,sender_id")
      .in("match_id", allIds)
      .order("created_at", { ascending: false }).limit(1000));
  }
  const idToOther = {};
  unique.forEach(m => m.matchIds.forEach(id => { idToOther[id] = m.otherId; }));
  if (msgErr) state.matchesError = msgErr.message || "Could not load chat previews.";
  const hiddenMsgs = safeJsonSet("chanceV2HiddenMsgs");
  const last = {};
  for (const msg of msgs || []) {
    if (hiddenMsgs.has(msg.id)) continue;
    const other = idToOther[msg.match_id];
    if (other && !last[other]) last[other] = msg;
  }
  if (state.user?.id !== uid) return;
  state.matchesLoading = false;
  preloadPhotos(unique.map(m => byId[m.otherId]?.avatar_url), "low", "thumb").catch(() => {});
  state.matches = unique.filter(m => byId[m.otherId] && !state.blockedIds.has(m.otherId)).map(m => ({
    matchId: m.id, matchIds: m.matchIds, person: byId[m.otherId],
    last: last[m.otherId] || null, createdAt: m.created_at,
  })).sort((x,y) => new Date(y.last?.created_at || y.createdAt) - new Date(x.last?.created_at || x.createdAt));
  if (state.view === "app" && state.tab === "matches") render();
}
async function loadLikes() {
  if (!canUseApp() || state.migrationMissing) { state.likes = []; return; }
  state.likesLoading = true;
  const { data, error } = await sb.rpc("get_likes_received", { p_limit: 50 });
  state.likesLoading = false;
  if (error) {
    if (/function|schema cache/i.test(error.message || "")) state.migrationMissing = true;
    state.likesError = error.message || "Could not load Likes.";
    state.likes = [];
  } else {
    state.migrationMissing = false; state.likesError = "";
    state.likes = data || [];
    preloadPhotos(state.likes.slice(0, 12).map(p => photosOf(p)[0]), "low", "card").catch(() => {});
    preloadPhotos(state.likes.slice(0, 4).flatMap(p => photosOf(p)), "low", "hero").catch(() => {});
  }
  const typing = ["group-search","place-search"].includes(document.activeElement?.id);
  if (state.view === "app" && state.tab !== "groups" && !typing) render();
}
function viewMatches() {
  const head = `<main class="screen"><div class="topbar">${logo(true)}
    <button class="avatar-btn" data-act="open-settings" aria-label="Settings">${thumb(state.profile,"")}</button></div>
    <h2 class="page">${state.matchesTab==="likes"?"Likes":"Chats"}${state.matchesTab==="likes"?' <span class="tag">Free</span>':""}</h2>
    ${state.matchesTab==="chats" && state.likes.length ? `<button class="likes-banner" data-act="go-likes">New likes ›</button>` : ""}
    <div class="subtabs">
      <button data-act="matches-tab" data-tab="chats" class="${state.matchesTab==="chats"?"on":""}" ${state.matchesTab==="chats"?'aria-current="page"':""}>Chats${state.notifyDots.matches?'<span class="badge-dot"></span>':""}</button>
      <button data-act="matches-tab" data-tab="likes" class="${state.matchesTab==="likes"?"on":""}" ${state.matchesTab==="likes"?'aria-current="page"':""}>Likes${state.notifyDots.likes?'<span class="badge-dot"></span>':""}</button>
    </div>${setupBanner()}`;
  if (state.matchesTab === "likes") {
    if (state.likesLoading) return `${head}${skeletonCards(4)}</main>`;
    if (state.likesError && !state.migrationMissing) return `${head}<div class="empty">
      <div class="big">Could not load Likes</div><p class="note">${esc(state.likesError)}</p>
      <button class="btn primary small" data-act="likes-retry">Try again</button></div></main>`;
    if (!state.likes.length) return `${head}<div class="empty">
      ${emptyIllustration()}<div class="big">Good things take chance.</div><p class="note">When someone likes you, they will appear here — free, no lock.</p></div></main>`;
    return `${head}<div class="grid2">${state.likes.map(p => {
      const photos = photosOf(p);
      const idx = Math.min(state.likePhotoIdx[p.id] || 0, Math.max(photos.length - 1, 0));
      const url = photos[idx];
      return `<div class="like-card">
        <button class="like-photo" data-act="like-photo" data-id="${esc(p.id)}" aria-label="Change picture"${url ? ` data-ambient="${esc(photoSrc(url, "card"))}"` : ""}>
          ${url ? `<span class="ambient-halo" aria-hidden="true"></span>` : ""}${esc(initials(p.first_name))}${photoImg(url, "", "card")}
          ${photos.length > 1 ? `<span class="dots like-dots">${photos.map((_,j)=>`<i class="${j===idx?"on":""}"></i>`).join("")}</span>` : ""}</button>
        <div class="like-body">
          <button class="like-name" data-act="like-profile" data-id="${esc(p.id)}"><b>${esc(p.first_name)}, ${esc(p.age)} ${p.verified?'<span class="verified">✓</span>':""}</b><span aria-hidden="true">›</span></button>
          <span class="row-sub">${esc(p.location || "")}</span>
          <span class="like-msg">${p.like_message ? `“${esc(p.like_message)}”` : ""}</span>
          <span class="like-actions">
            <button class="btn ghost" data-act="like-pass" data-id="${esc(p.id)}" aria-label="Pass">✕</button>
            <button class="btn primary" data-act="like-back" data-id="${esc(p.id)}">Like back</button>
          </span></div></div>`;
    }).join("")}</div></main>`;
  }
  if (state.matchesError && !state.matches.length) return `${head}<div class="empty">
    <div class="big">Could not load chats</div><p class="note">${esc(state.matchesError)}</p>
    <button class="btn primary small" data-act="matches-retry">Try again</button></div></main>`;
  if (state.matchesLoading && !state.matches.length) return `${head}${skeletonCards(3)}</main>`;
  if (!state.matches.length) return `${head}<div class="empty">
    ${emptyIllustration()}<div class="big">A good conversation starts with a chance</div><p class="note">Like someone in Swipe. If they like you back, your chat starts here.</p>
    <button class="btn primary small" data-act="tab" data-tab="home">Go to Swipe</button></div></main>`;
  const when = d => { const t = new Date(d);
    return t.toDateString() === new Date().toDateString()
      ? t.toLocaleTimeString(appLocale(), {hour:"2-digit",minute:"2-digit",timeZone:"Europe/Warsaw"})
      : t.toLocaleDateString(appLocale(), {day:"numeric",month:"short",timeZone:"Europe/Warsaw"}); };
  return `${head}<div>${state.matches.map(m => {
    const seen = Number(localStorage.getItem("chanceV2Seen:" + m.matchId) || 0);
    const unread = m.last && m.last.sender_id !== state.user.id &&
      new Date(m.last.created_at).getTime() > seen;
    return `<div class="chat-row">
    <button class="row-item" data-act="open-chat" data-id="${esc(m.matchId)}">
      ${thumb(m.person)}
      <span class="row-main"><span class="row-name">${esc(m.person.first_name)}${m.person.age ? `, ${esc(m.person.age)}` : ""}
        ${m.person.verified?'<span class="verified">✓</span>':""}${unread?'<span class="unread-dot" aria-label="Unread"></span>':""}</span>
      <span class="row-sub" data-user-content>${esc(m.last ? (m.last.sender_id===state.user.id ? tr("You:") + " " : "") + (m.last.message_type === "voice" ? tr("🎤 Voice message") : m.last.body || "") : tr("Matched — say hello"))}</span></span>
      <span class="row-sub">${m.last ? when(m.last.created_at) : ""}</span>
    </button>
    <button class="icon-btn" data-act="chat-row-menu" data-id="${esc(m.matchId)}" aria-label="Chat options">⋯</button>
    </div>`; }).join("")}</div></main>`;
}
async function likeBack(personId, isLike) {
  const p = state.likes.find(x => x.id === personId); if (!p || state.busy.like) return;
  state.busy.like = true;
  const { error } = await saveSwipe(p.id, isLike);
  state.busy.like = false;
  if (error) return toast(error.message || "Could not save.");
  state.likes = state.likes.filter(x => x.id !== p.id); render();
  if (isLike) { await loadMatches(); checkMatch(p); setTimeout(() => checkMatch(p), 1400); }
}

/* ---------------- Voice messages (Stage 3, supabase-008) ----------------
   Private bucket "voice-messages"; path match/<id>/<uid>/<file> or
   group/<id>/<uid>/<file>; playback via signed URL. Before SQL008 runs,
   selects fall back to old columns and sending explains voice is not
   switched on yet — the recording is kept for retry, never faked. */
const VOICE_MAX_SECONDS = 120, VOICE_WARN_SECONDS = 110;
const MSG_COLS = "id,match_id,sender_id,body,message_type,audio_path,duration_seconds,created_at";
const MSG_COLS_OLD = "id,match_id,sender_id,body,created_at";
const GROUP_MSG_COLS = "id,group_id,sender_id,kind,body,place_name,place_kind,place_area,place_vibe,audio_path,duration_seconds,created_at";
const GROUP_MSG_COLS_OLD = "id,group_id,sender_id,kind,body,place_name,place_kind,place_area,place_vibe,created_at";
const MSG_PAGE = 100;
const mergeMsgs = (existing, incoming) => {
  const byId = new Map((existing || []).map(m => [m.id, m]));
  (incoming || []).forEach(m => { if (m?.id) byId.set(m.id, m); });
  return [...byId.values()].sort((a, b) =>
    String(a.created_at).localeCompare(String(b.created_at)) ||
    String(a.id).localeCompare(String(b.id)));
};
const beforeFilter = m =>
  `created_at.lt."${m.created_at}",and(created_at.eq."${m.created_at}",id.lt.${m.id})`;
async function selectMessages(ids, before = null) {
  const run = cols => {
    let q = sb.from("messages").select(cols).in("match_id", ids)
      .order("created_at", { ascending: false }).order("id", { ascending: false });
    if (before) q = q.or(beforeFilter(before));
    return q.limit(MSG_PAGE + 1);
  };
  let res = await run(MSG_COLS);
  if (res.error && /column|schema cache/i.test(res.error.message || ""))
    res = await run(MSG_COLS_OLD);
  if (!res.error && res.data) {
    res.hasOlder = res.data.length > MSG_PAGE;
    res.data = res.data.slice(0, MSG_PAGE);
  }
  return res;
}
async function selectGroupMessages(groupId, before = null) {
  const run = cols => {
    let q = sb.from("group_messages").select(cols).eq("group_id", groupId)
      .order("created_at", { ascending: false }).order("id", { ascending: false });
    if (before) q = q.or(beforeFilter(before));
    return q.limit(MSG_PAGE + 1);
  };
  let res = await run(GROUP_MSG_COLS);
  if (res.error && /column|schema cache/i.test(res.error.message || ""))
    res = await run(GROUP_MSG_COLS_OLD);
  if (!res.error && res.data) {
    res.hasOlder = res.data.length > MSG_PAGE;
    res.data = res.data.slice(0, MSG_PAGE);
  }
  return res;
}
const loadOlderHtml = isGroup => {
  const has = isGroup ? state.groupHasOlder : state.chatHasOlder;
  const loading = isGroup ? state.groupLoadingOlder : state.chatLoadingOlder;
  if (!has) return "";
  return `<button class="btn ghost small chat-load-older" data-act="${isGroup ? "group" : "chat"}-load-older" ${loading ? "disabled" : ""}>${loading ? "Loading…" : "Load older messages"}</button>`;
};
let chatResyncState = { id: null, busy: false, queued: false };
async function resyncChat(chatRef, initial = false) {
  if (!chatRef || state.chat !== chatRef) return;
  if (chatResyncState.busy && chatResyncState.id === chatRef.matchId) {
    chatResyncState.queued = true; return;
  }
  chatResyncState = { id: chatRef.matchId, busy: true, queued: false };
  try {
    const ids = chatRef.matchIds || [chatRef.matchId];
    const { data, error, hasOlder } = await selectMessages(ids);
    if (state.chat !== chatRef) return;
    if (error) {
      if (initial) state.chatError = error.message || "Could not load messages.";
    } else {
      state.chatError = "";
      const hidden = safeJsonSet("chanceV2HiddenMsgs");
      state.messages = mergeMsgs(state.messages, (data || []).filter(m => !hidden.has(m.id)));
      state.chatHasOlder = initial ? !!hasOlder : (state.chatHasOlder || !!hasOlder);
    }
    if (state.view === "chat" && state.chat === chatRef) render();
  } finally {
    const queued = chatResyncState.queued;
    chatResyncState = { id: null, busy: false, queued: false };
    if (queued && state.chat === chatRef) resyncChat(chatRef);
  }
}
async function loadOlderChat() {
  const chatRef = state.chat, oldest = state.messages[0];
  if (!chatRef || state.chatLoadingOlder || !state.chatHasOlder) return;
  if (!oldest) { state.chatHasOlder = false; return; }
  const el = $("#chat-msgs");
  const oldHeight = el?.scrollHeight || 0, oldTop = el?.scrollTop || 0;
  state.chatLoadingOlder = true; render();
  const ids = chatRef.matchIds || [chatRef.matchId];
  const { data, error, hasOlder } = await selectMessages(ids, oldest);
  state.chatLoadingOlder = false;
  if (state.chat !== chatRef) return;
  if (error) { render(); return toast("Could not load older messages."); }
  const hidden = safeJsonSet("chanceV2HiddenMsgs");
  state.messages = mergeMsgs(state.messages, (data || []).filter(m => !hidden.has(m.id)));
  state.chatHasOlder = !!hasOlder;
  render();
  const next = $("#chat-msgs");
  if (next && oldHeight) next.scrollTop = oldTop + (next.scrollHeight - oldHeight);
}
let groupResyncState = { id: null, busy: false, queued: false };
const groupMsgVisible = (m, cleared, hiddenMsgs) =>
  new Date(m.created_at).getTime() > cleared && !hiddenMsgs.has(m.id);
async function resyncGroup(g, initial = false) {
  if (!g || state.groupChat !== g) return;
  if (groupResyncState.busy && groupResyncState.id === g.id) {
    groupResyncState.queued = true; return;
  }
  groupResyncState = { id: g.id, busy: true, queued: false };
  try {
    const { data, error, hasOlder } = await selectGroupMessages(g.id);
    if (state.groupChat !== g) return;
    if (error) {
      if (initial) state.groupChatError = error.message || "Could not load messages.";
    } else {
      state.groupChatError = "";
      const cleared = Number(localStorage.getItem("chanceV2GroupCleared:" + g.id) || 0);
      const hiddenMsgs = safeJsonSet("chanceV2HiddenGroupMsgs");
      state.groupMessages = mergeMsgs(state.groupMessages,
        (data || []).filter(m => groupMsgVisible(m, cleared, hiddenMsgs)));
      const rawOldest = (data || [])[(data || []).length - 1];
      const more = !!hasOlder && !(rawOldest && new Date(rawOldest.created_at).getTime() <= cleared);
      state.groupHasOlder = initial ? more : (state.groupHasOlder || more);
    }
    if (state.view === "group-chat" && state.groupChat === g) render();
  } finally {
    const queued = groupResyncState.queued;
    groupResyncState = { id: null, busy: false, queued: false };
    if (queued && state.groupChat === g) resyncGroup(g);
  }
}
async function loadOlderGroup() {
  const g = state.groupChat, oldest = state.groupMessages[0];
  if (!g || state.groupLoadingOlder || !state.groupHasOlder) return;
  if (!oldest) { state.groupHasOlder = false; return; }
  const el = $("#chat-msgs");
  const oldHeight = el?.scrollHeight || 0, oldTop = el?.scrollTop || 0;
  state.groupLoadingOlder = true; render();
  const { data, error, hasOlder } = await selectGroupMessages(g.id, oldest);
  state.groupLoadingOlder = false;
  if (state.groupChat !== g) return;
  if (error) { render(); return toast("Could not load older messages."); }
  const cleared = Number(localStorage.getItem("chanceV2GroupCleared:" + g.id) || 0);
  const hiddenMsgs = safeJsonSet("chanceV2HiddenGroupMsgs");
  state.groupMessages = mergeMsgs(state.groupMessages,
    (data || []).filter(m => groupMsgVisible(m, cleared, hiddenMsgs)));
  const rawOldest = (data || [])[(data || []).length - 1];
  state.groupHasOlder = !!hasOlder &&
    !(rawOldest && new Date(rawOldest.created_at).getTime() <= cleared);
  render();
  const next = $("#chat-msgs");
  if (next && oldHeight) next.scrollTop = oldTop + (next.scrollHeight - oldHeight);
}
const MIC_ICON = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>`;
const fmtVoiceTime = sec => {
  sec = Math.max(0, Math.round(sec || 0));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
};
function voiceBars(seed, count = 22) {
  let h = 0; const str = String(seed || "voice");
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return Array.from({ length: count }, (_, i) => {
    h = (h * 1103515245 + 12345) >>> 0;
    const height = 6 + (h % 17);
    return `<i style="height:${height}px" data-bar="${i}"></i>`;
  }).join("");
}
let voiceRec = null;        // recording / preview / sending / error state
let voicePlayer = { id: null, audio: null, playing: false };
let voicePreviewAudio = null;
const signedVoiceUrls = new Map();  // audio_path -> {url, exp}
const voiceSpeeds = {};             // message id -> 1 | 1.5 | 2
function voiceContext(isGroup) {
  return isGroup
    ? { type: "group", id: state.groupChat?.id, ref: state.groupChat }
    : { type: "match", id: state.chat?.matchId, ref: state.chat };
}
function voiceForThisChat(isGroup) {
  if (!voiceRec) return false;
  const ctx = voiceContext(isGroup);
  return voiceRec.ctx.type === ctx.type && voiceRec.ctx.id === ctx.id;
}
function composerHtml(isGroup) {
  if (voiceForThisChat(isGroup)) {
    const v = voiceRec;
    if (v.phase === "recording") return `<div class="composer voice-composer" role="group" aria-label="Recording voice message">
      <span class="voice-dot" aria-hidden="true"></span>
      <span class="voice-timer" id="voice-timer">0:00</span>
      <span class="voice-wave live" id="voice-wave" aria-hidden="true">${voiceBars("live")}</span>
      <button class="btn ghost small" type="button" data-act="voice-cancel">Cancel</button>
      <button class="send voice-stop" type="button" data-act="voice-stop" aria-label="Stop recording">■</button>
    </div>`;
    if (v.phase === "sending") return `<div class="composer voice-composer" role="status">
      <span class="spinner small" aria-hidden="true"></span>
      <span class="voice-status">Sending voice…</span>
    </div>`;
    const playing = voicePreviewAudio && !voicePreviewAudio.paused;
    return `<div class="composer voice-composer" role="group" aria-label="Voice message preview">
      <button class="voice-play" type="button" data-act="voice-preview-play"
        aria-label="${playing ? "Pause" : "Play"} preview">${playing ? "❚❚" : "▶"}</button>
      <span class="voice-wave" aria-hidden="true">${voiceBars("preview" + v.duration)}</span>
      <span class="voice-timer">${fmtVoiceTime(v.duration)}</span>
      ${v.phase === "error" ? `<span class="voice-error">${esc(v.error)}</span>` : ""}
      <button class="btn ghost small" type="button" data-act="voice-cancel">Cancel</button>
      <button class="btn primary small voice-send" type="button" data-act="voice-send">${v.phase === "error" ? "Retry" : "Send voice"}</button>
    </div>`;
  }
  return `<form class="composer" id="${isGroup ? "group-composer" : "composer"}">
    <button class="icon-btn" type="button" data-act="${isGroup ? "group-plus" : "chat-plus"}" aria-label="Date place">＋</button>
    <textarea id="chat-input" rows="1" maxlength="2000" placeholder="Message…" enterkeyhint="send">${esc(state.chatDraft || "")}</textarea>
    <button class="icon-btn voice-mic" type="button" data-act="voice-start" data-group="${isGroup ? 1 : 0}" aria-label="Record voice message">${MIC_ICON}</button>
    <button class="send" type="submit" aria-label="Send">↑</button>
  </form>`;
}
function voiceBubbleInner(m) {
  const playing = voicePlayer.id === m.id && voicePlayer.playing;
  const speed = voiceSpeeds[m.id] || 1;
  return `<span class="voice-row" data-voice-bubble="${esc(m.id)}">
    <button class="voice-play" type="button" data-act="voice-play" data-id="${esc(m.id)}"
      aria-label="${playing ? "Pause" : "Play"} voice message">${playing ? "❚❚" : "▶"}</button>
    <span class="voice-wave" aria-hidden="true">${voiceBars(m.id)}</span>
    <span class="voice-dur" data-voice-dur>${fmtVoiceTime(m.duration_seconds)}</span>
    <button class="voice-speed" type="button" data-act="voice-speed" data-id="${esc(m.id)}"
      aria-label="Playback speed">${speed}×</button>
  </span>`;
}
function pickVoiceMime() {
  if (typeof MediaRecorder === "undefined") return null;
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4",
                      "audio/ogg;codecs=opus", "audio/ogg", ""];
  for (const mime of candidates) {
    if (!mime || MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return null;
}
function normalizeVoiceMime(mime) {
  const base = String(mime || "").split(";")[0].trim().toLowerCase();
  if (base === "audio/x-m4a" || base === "audio/m4a" || base === "video/mp4") return "audio/mp4";
  return ["audio/webm", "audio/mp4", "audio/ogg", "audio/mpeg"].includes(base) ? base : "audio/webm";
}
function voiceErrorText(err, stage) {
  const raw = String(err?.message || err?.error || err || "unknown error")
    .replace(/https?:\/\/\S+/gi, "[url]").replace(/\s+/g, " ").trim().slice(0, 180);
  const code = err?.code || err?.statusCode || err?.status || "";
  console.error("[Chance voice]", { stage, code: String(code || ""), message: raw });
  if (/bucket not found|function|schema cache|does not exist/i.test(raw))
    return `Voice messages are not switched on yet (${stage}${code ? " " + code : ""}: ${raw}).`;
  if (/blocked/i.test(raw)) return `You cannot message this person (${stage}: ${raw}).`;
  if (/ended/i.test(raw)) return `This group ended (${stage}: ${raw}).`;
  return `Voice not sent (${stage}${code ? " " + code : ""}: ${raw}). Retry.`;
}
async function startVoice(isGroup) {
  if (voiceRec) return;
  const ctx = voiceContext(isGroup);
  if (!ctx.id) return;
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
    return toast("Voice recording is not supported in this browser.");
  }
  const mime = pickVoiceMime();
  if (mime === null) return toast("Voice recording is not supported in this browser.");
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) {
    return toast(err?.name === "NotAllowedError" || err?.name === "SecurityError"
      ? "Microphone blocked. Allow microphone in your browser settings."
      : "Microphone not available.");
  }
  if (voiceRec) { stream.getTracks().forEach(t => t.stop()); return; }
  state.chatDraft = $("#chat-input")?.value || "";
  const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  voiceRec = {
    phase: "recording", ctx, recorder, stream, chunks: [],
    mime: normalizeVoiceMime(recorder.mimeType || mime),
    startedAt: Date.now(), elapsed: 0, timer: null,
    blob: null, url: null, duration: 0, error: "", cancelled: false,
    analyser: null, audioCtx: null,
  };
  recorder.ondataavailable = e => { if (e.data?.size) voiceRec?.chunks.push(e.data); };
  recorder.onstop = finishVoiceRecording;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) {
      voiceRec.audioCtx = new AC();
      const source = voiceRec.audioCtx.createMediaStreamSource(stream);
      voiceRec.analyser = voiceRec.audioCtx.createAnalyser();
      voiceRec.analyser.fftSize = 64;
      source.connect(voiceRec.analyser);
    }
  } catch { voiceRec.analyser = null; }
  recorder.start(250);
  voiceRec.timer = setInterval(tickVoice, 200);
  render();
}
function tickVoice() {
  const v = voiceRec;
  if (!v || v.phase !== "recording") return;
  v.elapsed = (Date.now() - v.startedAt) / 1000;
  const timerEl = $("#voice-timer");
  if (timerEl) {
    const warn = v.elapsed >= VOICE_WARN_SECONDS;
    timerEl.textContent = fmtVoiceTime(v.elapsed) +
      (warn ? ` · ${Math.max(0, Math.ceil(VOICE_MAX_SECONDS - v.elapsed))}s left` : "");
    timerEl.classList.toggle("warn", warn);
  }
  const wave = $("#voice-wave");
  if (wave) {
    const bars = wave.querySelectorAll("i");
    let levels = null;
    if (v.analyser) {
      const data = new Uint8Array(v.analyser.frequencyBinCount);
      v.analyser.getByteFrequencyData(data);
      levels = bars.length ? Array.from(bars, (_, i) =>
        data[Math.floor(i / bars.length * data.length)] / 255) : null;
    }
    bars.forEach((bar, i) => {
      const level = levels ? levels[i]
        : 0.35 + 0.3 * Math.abs(Math.sin(Date.now() / 280 + i * 0.7));
      bar.style.height = `${5 + Math.round(level * 20)}px`;
    });
  }
  if (v.elapsed >= VOICE_MAX_SECONDS) stopVoiceRecording();
}
function stopVoiceRecording() {
  const v = voiceRec;
  if (!v || v.phase !== "recording") return;
  v.elapsed = Math.min((Date.now() - v.startedAt) / 1000, VOICE_MAX_SECONDS);
  clearInterval(v.timer);
  if (v.recorder.state !== "inactive") v.recorder.stop();
  else finishVoiceRecording();
}
function finishVoiceRecording() {
  const v = voiceRec;
  if (!v) return;
  v.stream?.getTracks().forEach(t => t.stop());
  v.audioCtx?.close().catch(() => {});
  if (v.cancelled) { voiceRec = null; render(); return; }
  v.mime = normalizeVoiceMime(v.mime);
  v.blob = new Blob(v.chunks, { type: v.mime });
  v.duration = Math.max(1, Math.min(VOICE_MAX_SECONDS, Math.round(v.elapsed)));
  if (v.elapsed < 0.6 || !v.blob.size) {
    voiceRec = null; render();
    return toast("Too short. Tap the mic and speak a little longer.");
  }
  v.url = URL.createObjectURL(v.blob);
  v.phase = "preview";
  render();
}
function cancelVoice() {
  const v = voiceRec;
  if (!v) return;
  if (v.phase === "sending") return;
  v.cancelled = true;
  clearInterval(v.timer);
  if (voicePreviewAudio) { voicePreviewAudio.pause(); voicePreviewAudio = null; }
  if (v.phase === "recording" && v.recorder.state !== "inactive") v.recorder.stop();
  else {
    v.stream?.getTracks().forEach(t => t.stop());
    if (v.url) URL.revokeObjectURL(v.url);
    voiceRec = null; render();
  }
}
function cleanupVoice() {
  const v = voiceRec;
  if (!v) return;
  v.cancelled = true;
  clearInterval(v.timer);
  if (voicePreviewAudio) { voicePreviewAudio.pause(); voicePreviewAudio = null; }
  try { if (v.recorder?.state !== "inactive") v.recorder.stop(); } catch {}
  v.stream?.getTracks().forEach(t => t.stop());
  v.audioCtx?.close().catch(() => {});
  if (v.url) URL.revokeObjectURL(v.url);
  voiceRec = null;
}
function toggleVoicePreview() {
  const v = voiceRec;
  if (!v?.url) return;
  stopVoicePlayer();
  if (!voicePreviewAudio) {
    voicePreviewAudio = new Audio(v.url);
    voicePreviewAudio.onended = () => { if (voiceRec) render(); };
  }
  if (voicePreviewAudio.paused) voicePreviewAudio.play().catch(() => toast("Could not play preview."));
  else voicePreviewAudio.pause();
  render();
}
async function sendVoice() {
  const v = voiceRec;
  if (!v?.blob || v.phase === "sending") return;
  if (voicePreviewAudio) { voicePreviewAudio.pause(); voicePreviewAudio = null; }
  v.phase = "sending"; v.error = "";
  render();
  const ext = /mp4/.test(v.mime) ? "m4a" : /ogg/.test(v.mime) ? "ogg" : "webm";
  const path = `${v.ctx.type}/${v.ctx.id}/${state.user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
  let uploaded = false, stage = "upload";
  try {
    const { error: upError } = await sb.storage.from("voice-messages")
      .upload(path, v.blob, { contentType: normalizeVoiceMime(v.mime), upsert: false });
    if (upError) throw upError;
    uploaded = true; stage = "send";
    const rpc = v.ctx.type === "group" ? "send_group_voice" : "send_voice_message";
    const args = v.ctx.type === "group"
      ? { p_group_id: v.ctx.id, p_audio_path: path, p_duration_seconds: v.duration }
      : { p_match_id: v.ctx.id, p_audio_path: path, p_duration_seconds: v.duration };
    const { data: msgId, error: rpcError } = await sb.rpc(rpc, args);
    if (rpcError) throw rpcError;
    const msg = v.ctx.type === "group"
      ? { id: msgId, group_id: v.ctx.id, sender_id: state.user.id, kind: "voice",
          body: null, audio_path: path, duration_seconds: v.duration,
          created_at: new Date().toISOString() }
      : { id: msgId, match_id: v.ctx.id, sender_id: state.user.id, message_type: "voice",
          body: null, audio_path: path, duration_seconds: v.duration,
          created_at: new Date().toISOString() };
    signedVoiceUrls.set(path, { url: v.url, exp: Date.now() + 3600e3 });
    const list = v.ctx.type === "group" ? state.groupMessages : state.messages;
    const stillHere = v.ctx.type === "group"
      ? state.groupChat === v.ctx.ref : state.chat === v.ctx.ref;
    if (stillHere && !list.some(m => m.id === msg.id)) {
      list.push(msg);
      list.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    }
    voiceRec = null;
    state.chatDraft = "";
    render(); scrollChat();
    if (v.ctx.type === "match") loadMatches();
  } catch (err) {
    if (uploaded) sb.storage.from("voice-messages").remove([path]).catch(() => {});
    if (!voiceRec) return;
    v.phase = "error";
    v.error = voiceErrorText(err, stage);
    render();
  }
}
async function signedVoiceUrl(path) {
  const cached = signedVoiceUrls.get(path);
  if (cached && cached.exp > Date.now()) return cached.url;
  const { data, error } = await sb.storage.from("voice-messages")
    .createSignedUrl(path, 3600);
  if (error || !data?.signedUrl) throw error || new Error("no signed url");
  signedVoiceUrls.set(path, { url: data.signedUrl, exp: Date.now() + 3500e3 });
  return data.signedUrl;
}
function stopVoicePlayer() {
  if (voicePlayer.audio) { voicePlayer.audio.pause(); }
  voicePlayer = { id: null, audio: null, playing: false };
}
async function toggleVoicePlay(msgId) {
  const msg = [...state.messages, ...state.groupMessages].find(m => m.id === msgId);
  if (!msg?.audio_path) return;
  if (voicePreviewAudio) { voicePreviewAudio.pause(); }
  if (voicePlayer.id === msgId && voicePlayer.audio) {
    if (voicePlayer.audio.paused) {
      voicePlayer.audio.play().catch(() => toast("Could not play voice message."));
      voicePlayer.playing = true;
    } else {
      voicePlayer.audio.pause();
      voicePlayer.playing = false;
    }
    render();
    return;
  }
  stopVoicePlayer();
  let url;
  try {
    url = await signedVoiceUrl(msg.audio_path);
  } catch {
    return toast("Voice message could not load. Try again.");
  }
  const audio = new Audio(url);
  audio.playbackRate = voiceSpeeds[msgId] || 1;
  voicePlayer = { id: msgId, audio, playing: true };
  audio.ontimeupdate = () => {
    const row = document.querySelector(`[data-voice-bubble="${msgId}"]`);
    if (!row || !audio.duration) return;
    const ratio = audio.currentTime / audio.duration;
    row.querySelectorAll(".voice-wave i").forEach((bar, i, bars) =>
      bar.classList.toggle("on", i / bars.length <= ratio));
    const dur = row.querySelector("[data-voice-dur]");
    if (dur) dur.textContent = fmtVoiceTime(audio.currentTime);
  };
  audio.onended = () => { voicePlayer.playing = false; render(); };
  audio.onerror = () => {
    signedVoiceUrls.delete(msg.audio_path);
    voicePlayer.playing = false;
    toast("Voice message could not load. Try again.");
    render();
  };
  audio.play().catch(() => { voicePlayer.playing = false; render(); });
  render();
}
function cycleVoiceSpeed(msgId) {
  const order = [1, 1.5, 2];
  const next = order[(order.indexOf(voiceSpeeds[msgId] || 1) + 1) % order.length];
  voiceSpeeds[msgId] = next;
  if (voicePlayer.id === msgId && voicePlayer.audio)
    voicePlayer.audio.playbackRate = next;
  render();
}

/* ---------------- Chat ---------------- */
async function openChat(matchId) {
  const match = typeof matchId === "object" ? matchId
    : state.matches.find(m => m.matchId === matchId);
  if (!match || state.blockedIds.has(match.person?.id)) return;
  if (state.channel && sb) { sb.removeChannel(state.channel); state.channel=null; }
  state.sheetMatch = null;
  cleanupVoice(); state.chatDraft = ""; state.chat = match; state.view = "chat"; state.messages = []; state.chatError = "";
  state.chatHasOlder = false; state.chatLoadingOlder = false;
  localStorage.setItem("chanceV2Seen:" + match.matchId, String(Date.now()));
  render();
  const chatRef = state.chat;
  const ids = chatRef.matchIds || [chatRef.matchId];
  let subscribedOnce = false;
  const channel = sb.channel("chance-v2-" + chatRef.matchId)
    .on("postgres_changes",
      { event: "INSERT", schema: "public", table: "messages",
        filter: `match_id=in.(${ids.join(",")})` },
      payload => {
        if (ids.includes(payload.new.match_id) && state.chat === chatRef) {
          state.messages = mergeMsgs(state.messages, [payload.new]);
          try{localStorage.setItem("chanceV2Seen:"+chatRef.matchId,String(new Date(payload.new.created_at).getTime()));}catch{}
          if (state.view === "chat" && state.chat === chatRef) render();
        }
      })
    .on("postgres_changes",
      { event: "DELETE", schema: "public", table: "messages" },
      payload => {
        state.messages = state.messages.filter(m => m.id !== payload.old.id);
        if (state.view === "chat" && state.chat === chatRef) render();
      });
  state.channel = channel;
  channel.subscribe(status => {
    if (state.channel !== channel) return;
    if (status === "SUBSCRIBED") {
      if (subscribedOnce || state.chatError) resyncChat(chatRef);
      subscribedOnce = true;
    } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") resyncChat(chatRef);
  });
  await resyncChat(chatRef, true);
  if (state.chat !== chatRef || state.view !== "chat") return;
  render(); scrollChat();
}
function scrollChat() {
  const el = $("#chat-msgs"); if (el) el.scrollTop = el.scrollHeight;
}
function viewChat() {
  const p = state.chat.person;
  let prev = null;
  const msgsHtml = state.messages.map(m => {
    const sep = dateSeparator(m.created_at, prev); prev = m.created_at;
    const place = /^📍 Date place: (.+)$/.exec(m.body || "");
    const knownPlace = place && PLACES.some(x => x.name === place[1]);
    if (place && !PLACES.length) ensurePlaces().then(()=>{const p=placeByName(place[1]); if(p) ensurePlacePhotos([p]); if(state.view==="chat") render();}).catch(()=>{});
    return `${sep}<div class="bubble ${m.sender_id===state.user.id?"me":"them"}${knownPlace?" place-bubble":""}${m.message_type==="voice"?" voice-bubble":""}"
      data-msg-id="${esc(m.id)}" data-sender="${esc(m.sender_id)}"
      ${knownPlace ? `tabindex="0" data-act="place" data-name="${esc(place[1])}"` : ""}>
      ${knownPlace ? placeBubbleInner(place[1]) : m.message_type==="voice" ? voiceBubbleInner(m) : esc(m.body)}
      <time>${new Date(m.created_at).toLocaleTimeString(appLocale(), {hour:"2-digit",minute:"2-digit",timeZone:"Europe/Warsaw"})}</time></div>`;
  }).join("");
  return `<main class="chat">
    <header class="chat-head">
      <button class="icon-btn" data-act="chat-back" aria-label="Back">←</button>
      <button class="row-item" style="flex:1;padding:0;min-height:52px" data-act="chat-profile">
        ${thumb(p)}<span class="row-main"><span class="row-name">${esc(p.first_name)}
        ${p.verified?'<span class="verified">✓</span>':""}</span>
        <span class="row-sub">${esc(p.age)} · ${esc(p.location || "")}</span></span></button>
      <button class="icon-btn" data-act="chat-menu" aria-label="Chat options">⋯</button>
    </header>
    <div class="chat-msgs" id="chat-msgs">
      ${state.chatError ? `<div class="empty"><div class="big">Could not load messages</div><p class="note">${esc(state.chatError)}</p></div>`
        : state.messages.length || state.chatHasOlder ? loadOlderHtml(false) + msgsHtml : `<div class="empty"><div class="big">Say hello</div></div>`}
    </div>
    ${composerHtml(false)}</main>`;
}
async function sendMessage() {
  const chatRef = state.chat;
  const input = $("#chat-input"), body = input.value.trim();
  if (!body) return;
  input.value = "";
  const { data, error } = await sb.from("messages")
    .insert({ match_id: chatRef.matchId, sender_id: state.user.id, body })
    .select("id,match_id,sender_id,body,created_at").single();
  if (error) { toast("Message not sent. Try again."); if (input.isConnected && !input.value) input.value = body; return; }
  if (state.chat === chatRef && !state.messages.some(m => m.id === data.id)) { state.messages.push(data); state.messages.sort((a,b)=>new Date(a.created_at)-new Date(b.created_at)); render(); scrollChat(); }
}
async function blockPerson(p, after) {
  if (!p) return;
  const { error } = await sb.from("blocks").insert({ blocker_id: state.user.id, blocked_id: p.id });
  if (error && !/duplicate|unique/i.test(error.message || "")) return toast(error.message);
  toast(`${p.first_name} blocked`);
  state.blockedIds.add(p.id); state.blockedProfiles = null;
  state.deck = state.deck.filter(x => x.id !== p.id);
  state.likes = state.likes.filter(x => x.id !== p.id);
  state.matches = state.matches.filter(m => m.person.id !== p.id);
  state.groupMembers = state.groupMembers.filter(m => m.user_id !== p.id);
  state.joinRequests = state.joinRequests.filter(r => r.person.id !== p.id);
  const wasOpenChat = state.chat?.person?.id === p.id;
  closeSheet();
  if (wasOpenChat) {
    state.chat = null; state.messages = [];
    state.view = "app"; state.tab = "matches"; state.matchesTab = "chats"; render();
  } else if (after) after();
  else render();
}
async function reportPerson(p, reason) {
  if (!p) return;
  const details = $("#report-details")?.value.trim();
  const blockToo = $("#report-block")?.checked;
  const { error } = await sb.from("reports").insert(
    { reporter_id: state.user.id, reported_id: p.id, reason, details: details ? details.slice(0,1000) : null });
  if (error) return toast(error.message || "Report not sent.");
  toast("Report sent. Thank you.");
  closeSheet();
  if (blockToo) await blockPerson(p, () => render());
}
async function deleteChat() {
  const target = state.sheetMatch || state.chat;
  if (!target) return;
  const ids = target.matchIds || [target.matchId];
  for (const id of ids) {
    const { error } = await sb.rpc("delete_match", { p_match_id: id });
    if (error) {
      toast(/function|schema cache/i.test(error.message || "")
        ? "Delete is not ready yet."
        : error.message || "Could not delete chat.");
      await loadMatches(); return;
    }
  }
  state.matches = state.matches.filter(m => m.person.id !== target.person.id);
  state.sheetMatch = null; state.chat = null; state.messages = [];
  closeSheet(); state.view = "app"; state.tab = "matches"; state.matchesTab = "chats";
  render(); toast("Chat deleted");
}


/* ---------------- Stage 12 moderation admin ----------------
   Role/status are decided in Postgres (SQL018). The Admin row is
   shown only when get_my_moderation_role() returns admin/moderator;
   every queue/decide RPC re-checks the role server-side. Before
   SQL018 both RPCs are missing and the app behaves as before. */
const accountRestricted = () =>
  ["suspended","banned"].includes(state.accountStatus?.status);
async function loadModerationState() {
  state.moderationRole = null; state.accountStatus = null;
  state.moderationSetupMissing = false;
  if (!state.user) return;
  const [roleRes, statusRes] = await Promise.all([
    sb.rpc("get_my_moderation_role"),
    sb.rpc("get_my_account_status"),
  ]);
  if (roleRes.error || statusRes.error) {
    const msg = (roleRes.error?.message || "") + (statusRes.error?.message || "");
    if (/function|schema cache|does not exist/i.test(msg)) {
      state.moderationSetupMissing = true; return;
    }
    return; // never lock a user out on a transient moderation read
  }
  state.moderationRole = roleRes.data || null;
  state.accountStatus = statusRes.data || { status: "active" };
}
const moderationDate = value => value ? new Date(value).toLocaleString(appLocale(),
  { timeZone: "Europe/Warsaw", day: "numeric", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit" }) : "";
const REPORT_REASON_LABELS = { spam: "Spam or scam", harassment: "Harassment",
  fake_profile: "Fake profile", inappropriate_photo: "Inappropriate photo",
  underage: "Underage", other: "Other" };
const ACCOUNT_STATUS_LABELS = { active: "Active", warned: "Warned",
  suspended: "Suspended", banned: "Banned" };
const accountStatusHtml = status => {
  const label = ACCOUNT_STATUS_LABELS[status] || status || "Active";
  return label === "Active"
    ? `<span data-i18n-key="Active [[account]]">Active</span>` : esc(label);
};
function appealHtml() {
  const a = state.accountStatus || {};
  if (a.appeal_status === "pending")
    return `<p class="note" style="text-align:left">Appeal sent. We will check it.</p>`;
  if (a.appeal_status)
    return `<p class="note" style="text-align:left">Appeal ${esc(a.appeal_status)}${a.appeal_decision_reason ? `: <span data-user-content>${esc(a.appeal_decision_reason)}</span>` : ""}</p>`;
  if (!a.can_appeal) return "";
  return `<label class="field">Appeal (once)<textarea id="appeal-message" maxlength="1000"
      placeholder="Tell us what happened">${esc(state.appealDraft || "")}</textarea></label>
    <p class="error" id="appeal-error"></p>
    <button class="btn primary" data-act="appeal-submit">Send appeal</button>`;
}
function accountStatusCardHtml() {
  const a = state.accountStatus;
  if (!a || (a.status === "active" && !a.appeal_status)) return "";
  const title = a.status === "warned" ? "Account warning"
    : a.status === "suspended" ? "Account suspended"
    : a.status === "banned" ? "Account banned" : "Account status";
  return `<div class="card account-status-card" style="margin-bottom:16px">
    <div class="group-label">${title}</div>
    ${a.reason ? `<p class="note" style="text-align:left">Reason: <span data-user-content>${esc(a.reason)}</span></p>` : ""}
    ${a.status === "suspended" && a.suspended_until
      ? `<p class="note" style="text-align:left">Until ${esc(moderationDate(a.suspended_until))} (Warsaw time).</p>` : ""}
    ${appealHtml()}
  </div>`;
}
function viewRestricted() {
  const a = state.accountStatus || {};
  return `<main class="screen settings-screen">
    <div class="topbar">${logo(true)}<span style="width:46px"></span></div>
    <h2 class="account-title">${a.status === "banned" ? "Account banned" : "Account suspended"}</h2>
    ${accountStatusCardHtml()}
    <div class="card"><p class="note" style="text-align:left">Swipe, Likes, chats and groups are paused for this account. You can appeal once, log out, or delete your account.</p></div>
    <div class="card" style="margin-top:16px">
      <button class="menu-row" data-act="logout">Log out <span class="chev">›</span></button>
    </div>
    <div class="card account-danger" style="margin-top:16px">
      <button class="menu-row danger" data-act="delete-account">Delete account</button>
    </div></main>`;
}
async function loadModerationQueue() {
  if (!state.moderationRole || state.adminLoading) return;
  state.adminLoading = true; state.adminError = "";
  if (state.view === "admin") render();
  try {
    if (state.adminTab === "feedback") {
      const { data, error } = await sb.rpc("get_feedback_inbox", { p_limit: 100 });
      if (error) throw error;
      state.adminFeedback = Array.isArray(data) ? data : [];
    } else if (state.adminTab === "appeals") {
      const { data, error } = await sb.rpc("get_moderation_appeals",
        { p_status: "pending", p_limit: 50 });
      if (error) throw error;
      state.adminAppeals = Array.isArray(data) ? data : [];
    } else {
      const { data, error } = await sb.rpc("get_moderation_queue",
        { p_status: state.adminTab, p_limit: 50 });
      if (error) throw error;
      state.adminQueue = Array.isArray(data) ? data : [];
    }
  } catch (e) {
    state.adminError = /moderator only/i.test(e.message || "")
      ? "Admin access is not switched on for this account."
      : state.adminTab === "feedback" && /function|schema cache|does not exist/i.test(e.message || "")
        ? "Feedback inbox is finishing setup (SQL020). Until then: Supabase → Table Editor → feedback."
        : (e.message || "Could not load the queue.");
  } finally {
    state.adminLoading = false;
    if (state.view === "admin") render();
  }
}
function moderationPersonHtml(person, fallback) {
  if (!person) return `<span data-user-content>${esc(fallback)}</span>`;
  return `<span class="admin-person">${thumb(person)}
    <span><b data-user-content>${esc(person.first_name || fallback)}${person.age ? `, ${esc(person.age)}` : ""}</b>
    <span class="row-sub" data-user-content>${esc(person.location || "")}</span></span></span>`;
}
function moderationEvidenceHtml(item) {
  const ev = item.evidence || {};
  const profile = ev.reported_profile || item.reported;
  const messages = Array.isArray(ev.messages) ? ev.messages : [];
  return `<details class="admin-evidence"><summary>Evidence</summary>
    ${profile ? `<div class="admin-evidence-profile">
      ${moderationPersonHtml(profile, "Reported person")}
      ${profile.bio ? `<p data-user-content>${esc(profile.bio)}</p>` : ""}
      ${(profile.interests || []).length ? `<div class="chips">${profile.interests.map(i => `<span class="chip on">${esc(i)}</span>`).join("")}</div>` : ""}
      <p class="note" style="text-align:left">${profile.verified ? "Verified photo ✓ · " : ""}Account: ${accountStatusHtml(profile.account_status)}</p>
    </div>` : ""}
    ${messages.length ? `<div class="admin-messages">${messages.map(m => `
      <div class="admin-message"><b data-user-content>${esc(m.sender_name || "Member")}</b>
      <span data-user-content>${m.message_type === "voice" ? `Voice message${m.duration_seconds ? ` · ${esc(m.duration_seconds)}s` : ""}` : esc(m.body || "")}</span>
      <time>${esc(moderationDate(m.created_at))}</time></div>`).join("")}</div>`
      : `<p class="note" style="text-align:left">No recent messages in this report.</p>`}
    ${(item.prior_actions || []).length ? `<div class="group-label">Earlier actions</div>
      ${item.prior_actions.map(a => `<p class="note" style="text-align:left">${esc(moderationDate(a.created_at))} · ${esc(a.action)}${a.reason ? `: <span data-user-content>${esc(a.reason)}</span>` : ""}</p>`).join("")}` : ""}
  </details>`;
}
function adminReportCard(item) {
  const open = ["open","reviewing"].includes(item.status);
  const assignedToMe = item.assigned_to && state.user && item.assigned_to === state.user.id;
  return `<article class="card admin-card">
    <div class="admin-card-head"><b>${esc(REPORT_REASON_LABELS[item.reason] || item.reason)}</b>
      <span class="tag">${esc(item.status)}</span></div>
    <p class="note" style="text-align:left">${esc(moderationDate(item.created_at))} · ${item.source === "group_report" ? "Group report" : "Profile report"}${item.group ? ` · <span data-user-content>${esc(item.group.name)}</span>` : ""}</p>
    <div class="admin-people">
      <div><span class="row-sub">Reported</span>${moderationPersonHtml(item.reported, "No reported user")}</div>
      <div><span class="row-sub">Reporter</span>${moderationPersonHtml(item.reporter, "Reporter")}</div>
    </div>
    ${item.details ? `<p data-user-content>${esc(item.details)}</p>` : ""}
    <p class="note" style="text-align:left">Account: ${item.target_status ? accountStatusHtml(item.target_status) : "—"}${item.assignee ? ` · Assigned: <span data-user-content>${esc(item.assignee.first_name || "")}</span>` : ""}${item.action_taken ? ` · Action: ${esc(item.action_taken)}` : ""}${item.appeal_status ? ` · Appeal: ${esc(item.appeal_status)}` : ""}</p>
    ${moderationEvidenceHtml(item)}
    ${open ? `<div class="admin-actions">
      ${assignedToMe
        ? `<button class="btn ghost small" data-act="admin-unassign" data-source="${esc(item.source)}" data-id="${esc(item.id)}">Unassign</button>`
        : `<button class="btn ghost small" data-act="admin-assign" data-source="${esc(item.source)}" data-id="${esc(item.id)}">Assign to me</button>`}
      <button class="btn ghost small" data-act="admin-decide-open" data-source="${esc(item.source)}" data-id="${esc(item.id)}" data-value="dismiss">Dismiss</button>
      ${item.target_user_id ? `
      <button class="btn ghost small" data-act="admin-decide-open" data-source="${esc(item.source)}" data-id="${esc(item.id)}" data-value="warn">Warn</button>
      <button class="btn ghost small" data-act="admin-decide-open" data-source="${esc(item.source)}" data-id="${esc(item.id)}" data-value="suspend">Suspend</button>
      <button class="btn danger small" data-act="admin-decide-open" data-source="${esc(item.source)}" data-id="${esc(item.id)}" data-value="ban">Ban</button>` : ""}
    </div>` : ""}
  </article>`;
}
function adminAppealCard(item) {
  const action = item.action || {};
  return `<article class="card admin-card">
    <div class="admin-card-head"><b>Appeal</b><span class="tag">${esc(item.status)}</span></div>
    <p class="note" style="text-align:left">${esc(moderationDate(item.created_at))} · ${esc(action.action || "")}${action.duration_days ? ` · ${esc(action.duration_days)} days` : ""} · Account: ${item.target_status ? accountStatusHtml(item.target_status) : "—"}</p>
    ${moderationPersonHtml(item.user, "Member")}
    ${action.reason ? `<p class="note" style="text-align:left">Reason: <span data-user-content>${esc(action.reason)}</span></p>` : ""}
    <p data-user-content>${esc(item.message)}</p>
    ${item.status === "pending" ? `<div class="admin-actions">
      <button class="btn ghost small" data-act="admin-appeal-open" data-id="${esc(item.id)}" data-value="uphold">Uphold</button>
      <button class="btn primary small" data-act="admin-appeal-open" data-id="${esc(item.id)}" data-value="overturn">Overturn</button>
    </div>` : ""}
  </article>`;
}
const FEEDBACK_CATEGORY_LABELS = { bug: "Bug", idea: "Idea",
  account: "Account", other: "Something else" };
function adminFeedbackCard(item) {
  const person = item.user || {};
  return `<article class="card admin-card">
    <div class="admin-card-head"><b>${esc(FEEDBACK_CATEGORY_LABELS[item.category] || item.category)}</b>
      <span class="tag">${esc(item.status)}</span></div>
    <p class="note" style="text-align:left">${esc(moderationDate(item.created_at))}${item.app_version ? ` · ${esc(item.app_version)}` : ""}${item.language ? ` · ${esc(item.language)}` : ""}</p>
    ${moderationPersonHtml(person.first_name ? person : null, "Member")}
    <p data-user-content>${esc(item.message)}</p>
    ${item.contact ? `<p class="note" style="text-align:left">Contact: <span data-user-content>${esc(item.contact)}</span></p>` : ""}
    ${item.status !== "done" ? `<div class="admin-actions">
      ${item.status === "new" ? `<button class="btn ghost small" data-act="admin-feedback-status" data-id="${esc(item.id)}" data-value="read">Mark reviewed</button>` : ""}
      <button class="btn primary small" data-act="admin-feedback-status" data-id="${esc(item.id)}" data-value="done">Done</button>
    </div>` : ""}
  </article>`;
}
function viewAdmin() {
  if (!state.moderationRole) return `<main class="screen">
    <div class="empty"><div class="big">Admin</div>
    <p class="note">Admin access is not switched on for this account.</p>
    <button class="btn primary small" data-act="admin-back">Back</button></div></main>`;
  const tab = (value, label) => `<button data-act="admin-tab" data-value="${value}"${label === "Open" ? ' data-i18n-key="Open [[admin]]"' : ""}
    class="${state.adminTab === value ? "on" : ""}" ${state.adminTab === value ? 'aria-current="page"' : ""}>${label}</button>`;
  const items = state.adminTab === "appeals" ? state.adminAppeals
    : state.adminTab === "feedback" ? state.adminFeedback : state.adminQueue;
  return `<main class="screen settings-screen admin-screen">
    <div class="topbar"><button class="icon-btn" data-act="admin-back" aria-label="Back">←</button>
      ${logo(true)}<button class="btn ghost small" data-act="admin-refresh">Refresh</button></div>
    <h2 class="account-title">Admin</h2>
    <p class="note" style="text-align:left">${state.adminTab === "feedback" ? "Feedback inbox" : "Moderation queue"} · ${esc(state.moderationRole)}</p>
    <div class="subtabs admin-tabs">${tab("open","Open")}${tab("reviewing","Reviewing")}${tab("actioned","Actioned")}${tab("dismissed","Dismissed")}${tab("appeals","Appeals")}${tab("feedback","Feedback")}</div>
    ${state.adminError ? `<div class="empty"><div class="big">Could not load</div><p class="note">${esc(state.adminError)}</p>
      <button class="btn primary small" data-act="admin-refresh">Try again</button></div>`
    : state.adminLoading ? `<div class="empty"><div class="big">Loading…</div></div>`
    : items.length ? `<div class="admin-list">${items.map(item =>
        state.adminTab === "appeals" ? adminAppealCard(item)
        : state.adminTab === "feedback" ? adminFeedbackCard(item) : adminReportCard(item)).join("")}</div>`
    : `<div class="empty"><div class="big">Nothing here</div><p class="note">No ${state.adminTab === "appeals" ? "appeals" : state.adminTab === "feedback" ? "feedback" : "reports"} waiting.</p></div>`}
  </main>`;
}
function moderationDecisionSheet() {
  const d = state.adminDecision; if (!d) return;
  const isAppeal = d.kind === "appeal";
  const title = isAppeal
    ? (d.action === "overturn" ? "Overturn appeal?" : "Uphold appeal?")
    : ({ dismiss: "Dismiss report?", warn: "Warn account?",
         suspend: "Suspend account?", ban: "Ban account?" }[d.action] || "Confirm?");
  const days = [1,3,7,30].map(n => `<button type="button" class="chip${d.duration === n ? " on" : ""}"
    data-act="admin-duration" data-value="${n}" aria-pressed="${d.duration === n}">${n === 1 ? "1 day" : n === 7 ? "1 week" : n === 30 ? "1 month" : `${n} days`}</button>`).join("");
  openSheet(`<h3>${title}</h3>
    ${!isAppeal && d.action === "suspend" ? `<div class="group-label" data-i18n-key="How long? [[suspend]]">How long?</div><div class="chips snooze-choices">${days}</div>` : ""}
    <label class="field">Reason<textarea id="admin-reason" maxlength="500"
      placeholder="Short, kind, clear">${esc(d.reason || "")}</textarea></label>
    <p class="error" id="admin-decision-error"></p>
    <button class="btn ${d.action === "ban" ? "danger" : "primary"}" data-act="admin-decide-confirm">Confirm</button>
    <button class="btn ghost" data-act="sheet-close">Cancel</button>`);
}

/* ---------------- Settings panel / Account / Edit ---------------- */
const snoozeActive = () => !!(state.profile?.snoozed_until
  && new Date(state.profile.snoozed_until) > new Date());
function notifyPrefs() {
  try { const v = JSON.parse(localStorage.getItem("chanceV2Notify") || "null");
    if (v) return { matches: v.matches !== false, groups: v.groups !== false, likes: v.likes !== false }; } catch {}
  return { matches: true, groups: true, likes: true };
}

/* ---------------- Stage 11 notifications ----------------
   In-app realtime toasts + dot badges, explicit browser permission,
   PWA service worker, Web Push subscription (SQL017). Push sending
   needs VAPID keys + send-push Edge Function (NOTIFICATIONS.md);
   until then the UI says setup is finishing — never fake "push on". */
const notifySeen = new Set();
function notifyOnce(key) {
  if (notifySeen.has(key)) return false;
  notifySeen.add(key);
  if (notifySeen.size > 300) notifySeen.delete(notifySeen.values().next().value);
  return true;
}
function showNotifyToast(category, title, body, target, id) {
  if (!notifyPrefs()[category]) return;
  const root = $("#notify-root"); if (!root) return;
  const el = document.createElement("div");
  el.className = "notify-toast";
  el.innerHTML = `<button class="notify-main" data-act="notify-open" data-target="${esc(target)}" data-id="${esc(id || "")}">
      <b></b><span></span></button>
    <button class="icon-btn notify-x" data-act="notify-close" aria-label="Close">✕</button>`;
  el.querySelector("b").textContent = title;
  el.querySelector("span").textContent = body;
  root.appendChild(el);
  while (root.children.length > 3) root.firstElementChild.remove();
  setTimeout(() => el.remove(), 6500);
  browserNotify(category, title, body, target, id);
}
async function browserNotify(category, title, body, target, id) {
  // System notification only when tab hidden + permission explicitly granted.
  if (!document.hidden || !("Notification" in window) || Notification.permission !== "granted") return;
  try {
    const reg = await navigator.serviceWorker?.ready;
    if (reg?.showNotification) await reg.showNotification(title, {
      body, icon: "icon.svg", badge: "icon.svg",
      tag: "chance-" + category,
      data: { url: "./#" + target + (id ? "/" + encodeURIComponent(id) : "") } });
  } catch {}
}
async function openNotifyTarget(target, id) {
  document.querySelectorAll(".notify-toast").forEach(x => x.remove());
  state.settingsPanel = false; state.settingsSection = null;
  if (target === "chat" && id) {
    state.notifyDots.matches = false;
    let m = state.matches.find(x => x.matchId === id || (x.matchIds || []).includes(id));
    if (!m) { await loadMatches();
      m = state.matches.find(x => x.matchId === id || (x.matchIds || []).includes(id)); }
    if (m) return openChat(m);
    state.view = "app"; state.tab = "matches"; state.matchesTab = "chats"; render(); return;
  }
  if (target === "group" && id) {
    state.notifyDots.groups = false;
    let g = state.groups.find(x => x.id === id);
    if (!g) { await loadGroups(); g = state.groups.find(x => x.id === id); }
    if (g && g.my_status === "joined") return openGroupChat(g);
    state.view = "app"; state.tab = "groups"; state.groupsTab = "mine"; render(); return;
  }
  if (target === "likes") { state.notifyDots.likes = false; state.view = "app"; state.tab = "matches"; state.matchesTab = "likes"; render(); loadLikes(); return; }
  if (target === "groups") { state.notifyDots.groups = false; state.view = "app"; state.tab = "groups"; state.groupsTab = "mine"; render(); loadGroups(); return; }
  state.notifyDots.matches = false; state.view = "app"; state.tab = "matches"; state.matchesTab = "chats"; render(); loadMatches(); loadLikes();
}
/* Push / system-notification deep links: #chat/<matchId>, #group/<groupId>,
   #likes, #groups, #matches (also #/chat/<id> and #chat?id=<id>).
   Auth hashes (recovery / access_token) are never treated as targets. */
function parsePushHash() {
  const raw = (location.hash || "").replace(/^#\/?/, "");
  if (!raw || /type=recovery|access_token=|refresh_token=/.test(raw)) return null;
  const [path, query] = raw.split("?");
  const parts = path.split("/").filter(Boolean);
  const target = parts[0];
  if (!["chat", "group", "likes", "groups", "matches", "chats"].includes(target)) return null;
  let id = parts[1] ? decodeURIComponent(parts[1]) : "";
  if (!id && query) id = new URLSearchParams(query).get("id") || "";
  return { target: target === "chats" ? "matches" : target, id };
}
function consumePushHash() {
  const link = parsePushHash();
  if (!link || !canUseApp()) return false;
  history.replaceState(history.state, "", location.pathname + location.search);
  openNotifyTarget(link.target, link.id);
  return true;
}
window.addEventListener("hashchange", () => { consumePushHash(); });
function personName(id) {
  return state.matches.find(m => m.person?.id === id)?.person?.first_name
    || state.likes.find(p => p.id === id)?.first_name || "";
}
let notifyRestartTimer = null;
function startNotifyChannel() {
  if (!sb || !state.user || state.notifyChannel) return;
  const uid = state.user.id;
  let subscribedOnce = false;
  const channel = sb.channel("chance-v2-notify-" + uid)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, ({ new: m }) => {
      if (!m || m.sender_id === uid || state.blockedIds.has(m.sender_id)) return;
      if (state.view === "chat" && (state.chat?.matchIds || [state.chat?.matchId]).includes(m.match_id)) return;
      if (!notifyOnce("msg:" + m.id)) return;
      state.notifyDots.matches = true; loadMatches();
      const name = personName(m.sender_id);
      showNotifyToast("matches", name ? tr("New message from {name}").replace("{name}", name) : tr("New message"),
        tr("Open Chats to reply."), "chat", m.match_id);
      if (state.view === "app") render();
    })
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "group_messages" }, ({ new: m }) => {
      if (!m || m.sender_id === uid || state.blockedIds.has(m.sender_id)) return;
      if (state.view === "group-chat" && state.groupChat?.id === m.group_id) return;
      if (!notifyOnce("gmsg:" + m.id)) return;
      state.notifyDots.groups = true;
      const g = state.groups.find(x => x.id === m.group_id);
      showNotifyToast("groups", g ? tr("New message in {name}").replace("{name}", g.name) : tr("New group message"),
        tr("Open My groups to reply."), "group", m.group_id);
      if (state.view === "app") render();
    })
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "matches" }, ({ new: m }) => {
      if (!m || (m.user_a !== uid && m.user_b !== uid)) return;
      if (!notifyOnce("match:" + m.id)) return;
      state.notifyDots.matches = true; loadMatches(); loadLikes();
      showNotifyToast("matches", tr("It's a match!"), tr("Say hello in Chats."), "chat", m.id);
      if (state.view === "app") render();
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "user_likes" }, ({ new: m }) => {
      if (!m || m.liked_id !== uid || m.is_like !== true || m.liker_id === uid) return;
      if (!notifyOnce("like:" + m.liker_id + ":" + (m.created_at || m.id || ""))) return;
      state.notifyDots.likes = true; loadLikes();
      showNotifyToast("likes", tr("Someone liked you"), tr("See them in Likes — free."), "likes", "");
      if (state.view === "app") render();
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "group_members" }, async ({ new: m, old: o }) => {
      if (!m) return;
      if (m.user_id === uid && m.status === "joined" && o?.status === "requested") {
        if (!notifyOnce("joined:" + m.group_id)) return;
        state.notifyDots.groups = true; await loadGroups();
        const g = state.groups.find(x => x.id === m.group_id);
        showNotifyToast("groups", tr("Request approved"),
          g ? tr("You joined {name}.").replace("{name}", g.name) : tr("Open My groups."), "group", m.group_id);
        if (state.view === "app") render();
        return;
      }
      if (m.status !== "requested" || m.user_id === uid) return;
      await loadGroups();
      const mine = state.groups.some(g => g.id === m.group_id && g.my_role === "admin" && g.my_status === "joined");
      if (!mine || !notifyOnce("joinreq:" + m.group_id + ":" + m.user_id)) return;
      state.notifyDots.groups = true;
      const g = state.groups.find(x => x.id === m.group_id);
      showNotifyToast("groups", tr("New join request"),
        g ? tr("Someone wants to join {name}.").replace("{name}", g.name) : tr("Open My groups."), "groups", "");
      if (state.view === "app") render();
    });
  state.notifyChannel = channel;
  channel.subscribe(status => {
    if (state.notifyChannel !== channel) return;
    if (status === "SUBSCRIBED") {
      if (subscribedOnce) { loadMatches(); loadLikes(); loadGroups(); }
      subscribedOnce = true;
    } else if (["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"].includes(status)) {
      state.notifyChannel = null;
      if (sb) sb.removeChannel(channel);
      clearTimeout(notifyRestartTimer);
      notifyRestartTimer = setTimeout(() => {
        if (canUseApp() && !state.notifyChannel) startNotifyChannel();
      }, 3000);
    }
  });
}
function stopNotifyChannel() {
  clearTimeout(notifyRestartTimer); notifyRestartTimer = null;
  if (state.notifyChannel && sb) sb.removeChannel(state.notifyChannel);
  state.notifyChannel = null;
  document.querySelectorAll(".notify-toast").forEach(x => x.remove());
}
/* Realtime catch-up when the tab/app returns or the network comes back:
   socket events missed while hidden/offline are refetched, and a dead
   notify channel is restarted instead of staying dead behind its guard. */
let lastRealtimeResyncAt = 0;
function resyncRealtime() {
  if (!canUseApp()) return;
  const now = Date.now();
  if (now - lastRealtimeResyncAt < 4000) return;
  lastRealtimeResyncAt = now;
  if (!state.notifyChannel) startNotifyChannel();
  if (state.view === "chat" && state.chat) resyncChat(state.chat);
  if (state.view === "group-chat" && state.groupChat) resyncGroup(state.groupChat);
  loadMatches(); loadLikes();
  if (state.tab === "groups" || state.view === "group-chat") loadGroups();
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") resyncRealtime();
});
window.addEventListener("online", resyncRealtime);
/* PWA + Web Push */
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent || "");
const isInstalled = () => window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true;
const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const vapidPublicKey = () => (window.CHANCE_PUSH_CONFIG?.vapidPublicKey || "").trim();
function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  if (!window.isSecureContext && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") return;
  navigator.serviceWorker.register("sw.js").then(() => refreshPushStatus()).catch(() => {});
}
async function refreshPushStatus() {
  if (isIos() && !isInstalled()) state.pushStatus = "ios-install";
  else if (!pushSupported()) state.pushStatus = "unsupported";
  else if (Notification.permission === "denied") state.pushStatus = "denied";
  else if (Notification.permission !== "granted") state.pushStatus = "default";
  else {
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      state.pushStatus = sub ? "subscribed" : (vapidPublicKey() ? "granted" : "setup");
      if (sub && state.user) savePushSubscription(sub).catch(() => {});
    } catch { state.pushStatus = vapidPublicKey() ? "granted" : "setup"; }
  }
  if (state.settingsPanel && state.settingsSection === "notifications") render();
}
function pushSettingsHtml() {
  const st = state.pushStatus;
  if (st === "unknown") refreshPushStatus();
  const note = text => `<p class="note" style="text-align:left">${text}</p>`;
  if (st === "ios-install") return note("On iPhone, add Chance to your Home Screen first: Share → Add to Home Screen, then enable notifications there.");
  if (st === "unsupported") return note("Notifications are not supported in this browser. In-app alerts still work.");
  if (st === "denied") return note("Notifications are blocked in browser settings. Allow them there, then come back.");
  if (st === "subscribed") return `${note("Push notifications are on for this device.")}
    <button class="btn ghost" data-act="notify-disable" ${state.pushBusy ? "disabled" : ""}>Turn off on this device</button>`;
  if (st === "setup") return note("Browser allowed. Push setup is finishing.");
  return `<button class="btn primary" data-act="notify-enable" ${state.pushBusy ? "disabled" : ""}>Enable notifications</button>
    ${note("Matches, messages, groups and likes — only what you switch on above.")}`;
}
const urlBase64ToUint8Array = base64 => {
  const padding = "=".repeat((4 - base64.length % 4) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
};
function pushKeyMatches(sub) {
  try {
    const want = urlBase64ToUint8Array(vapidPublicKey());
    const have = new Uint8Array(sub.options?.applicationServerKey || []);
    return have.length === want.length && have.every((b, i) => b === want[i]);
  } catch { return false; }
}
async function savePushSubscription(sub) {
  const j = sub.toJSON(); const prefs = notifyPrefs();
  // SQL021 claim RPC: same device, new account — endpoint row moves
  // to the signed-in user (possession of endpoint+keys is the proof).
  const { error: claimError } = await sb.rpc("claim_push_subscription", {
    p_endpoint: j.endpoint, p_p256dh: j.keys?.p256dh, p_auth: j.keys?.auth,
    p_notify_matches: prefs.matches, p_notify_groups: prefs.groups,
    p_notify_likes: prefs.likes,
    p_user_agent: (navigator.userAgent || "").slice(0, 512),
  });
  if (!claimError) return null;
  if (!/claim_push_subscription|PGRST202|42883|could not find/i.test(
      (claimError.code || "") + " " + (claimError.message || "")))
    return claimError;
  const { error } = await sb.from("push_subscriptions").upsert({
    user_id: state.user.id, endpoint: j.endpoint,
    p256dh: j.keys?.p256dh, auth: j.keys?.auth,
    notify_matches: prefs.matches, notify_groups: prefs.groups, notify_likes: prefs.likes,
    user_agent: (navigator.userAgent || "").slice(0, 512),
    updated_at: new Date().toISOString(), last_seen_at: new Date().toISOString(),
  }, { onConflict: "endpoint" });
  return error;
}
async function syncPushPrefs() {
  if (!state.user || state.pushStatus !== "subscribed") return;
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) await savePushSubscription(sub);
  } catch {}
}
async function enableNotifications() {
  if (state.pushBusy) return;
  if (isIos() && !isInstalled()) { state.pushStatus = "ios-install"; render(); return; }
  if (!pushSupported()) { state.pushStatus = "unsupported"; render(); return; }
  state.pushBusy = true; render();
  try {
    const permission = await Notification.requestPermission(); // explicit tap only
    if (permission !== "granted") {
      state.pushStatus = permission === "denied" ? "denied" : "default";
      toast("Notifications not enabled.");
      return;
    }
    if (!vapidPublicKey()) { state.pushStatus = "setup"; toast("Browser allowed. Push setup is finishing."); return; }
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (sub && !pushKeyMatches(sub)) { await sub.unsubscribe().catch(() => {}); sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({
      userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidPublicKey()) });
    const error = await savePushSubscription(sub);
    if (error) {
      state.pushStatus = "setup";
      toast(/push_subscriptions|relation|schema cache|does not exist/i.test(error.message || "")
        ? "Push setup is finishing." : (error.message || "Push setup is finishing."));
      return;
    }
    state.pushStatus = "subscribed";
    toast("Push notifications are on for this device.");
  } catch {
    toast("Notifications could not be enabled.");
  } finally { state.pushBusy = false; render(); }
}
async function disableNotifications() {
  if (state.pushBusy) return;
  state.pushBusy = true; render();
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await sb.from("push_subscriptions").delete().eq("endpoint", sub.endpoint).eq("user_id", state.user.id);
      await sub.unsubscribe().catch(() => {});
    }
    state.pushStatus = "granted";
    toast("Push turned off on this device.");
  } catch { toast("Could not turn off push."); }
  finally { state.pushBusy = false; render(); }
}
registerServiceWorker();

function captureFeedback() {
  if ($("#fb-message")) state.feedbackDraft.message = $("#fb-message").value;
  if ($("#fb-contact")) state.feedbackDraft.contact = $("#fb-contact").value;
}
function settingsPanelHtml() {
  if (!state.settingsPanel) return "";
  const sec = state.settingsSection;
  const theme = localStorage.getItem("chanceV2Theme") || "light";
  const themeBtn = (v,label,title) => `<button class="seg-btn${theme===v?" on":""}" data-act="theme" data-value="${v}" title="${title}" aria-pressed="${theme===v}">${label}</button>`;
  const row = (act, label, extra="") =>
    `<button class="settings-row" data-act="${act}" ${extra}>${label}<span class="chev">›</span></button>`;
  const sectionRow = (id, label) =>
    `<button class="settings-row" data-act="settings-section" data-value="${id}" aria-expanded="${sec===id}">${label}<span class="chev">${sec===id?"⌄":"›"}</span></button>`;
  const prefs = notifyPrefs();
  const notifyRow = (key, label) => `<div class="switch-row"><span>${label}</span>
    <button class="switch${prefs[key]?" on":""}" data-act="notify-toggle" data-value="${key}" aria-label="${label}" aria-pressed="${prefs[key]}"><i></i></button></div>`;
  const fb = state.feedbackDraft;
  const fbCat = (v,label) => `<button type="button" class="chip${fb.category===v?" on":""}" data-act="feedback-cat" data-value="${v}" aria-pressed="${fb.category===v}">${label}</button>`;
  return `<div class="settings-panel-back" data-act="settings-panel-back">
    <aside class="settings-panel" role="dialog" aria-modal="true" aria-label="Settings">
      <div class="settings-panel-head">${thumb(state.profile)}
        <span class="settings-profile-main"><b data-user-content>${esc(state.profile?.first_name || "")}, ${esc(state.profile?.age || "")}</b>
        <span class="row-sub" data-user-content>${esc(state.profile?.location || "")}</span></span>
        <button class="icon-btn" data-act="settings-close" aria-label="Close">✕</button></div>
      ${setupBanner()}
      <nav class="settings-rows">
        ${row("open-edit","Edit Profile")}
        ${sectionRow("language","Language")}
        ${sec==="language" ? `<div class="settings-section">
          ${(window.ChanceI18n ? window.ChanceI18n.LANGS : [["en","English"]]).map(([code,name]) =>
            `<button class="menu-row" data-act="language-set" data-value="${code}" aria-pressed="${window.ChanceI18n && window.ChanceI18n.lang===code}">${name} ${window.ChanceI18n && window.ChanceI18n.lang===code ? '<span class="chev">✓</span>' : ""}</button>`).join("")}
        </div>` : ""}
        ${sectionRow("theme","Theme")}
        ${sec==="theme" ? `<div class="settings-section"><div class="theme-row"><span>Theme</span>
          <span class="segmented">${themeBtn("light","Light","Light")}${themeBtn("cocoa","Cocoa","Warm cocoa dark")}${themeBtn("black","Black","True black")}</span></div></div>` : ""}
        ${sectionRow("notifications","Notifications")}
        ${sec==="notifications" ? `<div class="settings-section">
          ${notifyRow("matches","Matches")}${notifyRow("groups","Groups")}${notifyRow("likes","Likes")}
          ${pushSettingsHtml()}
          <p class="note" style="text-align:left">Saved on this device.</p></div>` : ""}
        ${sectionRow("feedback","Feedback")}
        ${sec==="feedback" ? `<div class="settings-section">${state.feedbackSent
          ? `<p class="note" style="text-align:left">Feedback sent. Thank you.</p>
             <button class="btn ghost" data-act="feedback-again">Send more feedback</button>`
          : `<div class="chips">${fbCat("bug","Bug")}${fbCat("idea","Idea")}${fbCat("account","Account")}${fbCat("other","Something else")}</div>
             <label class="field">Your feedback<textarea id="fb-message" maxlength="1000" placeholder="What happened? What would help?">${esc(fb.message)}</textarea></label>
             <label class="field">Contact (optional)<input id="fb-contact" maxlength="120" value="${esc(fb.contact)}" placeholder="Email or Telegram"></label>
             <p class="error" id="fb-error"></p>
             <button class="btn primary" data-act="feedback-send">Send feedback</button>`}
        </div>` : ""}
        ${row("account-open","Account Settings")}
        ${state.moderationRole ? row("admin-open","Admin") : ""}
      </nav>
    </aside></div>`;
}
function rpcMissing(error) {
  // PostgREST: PGRST202 = function not in schema cache (SQL not run yet).
  // Only this may fall back to the pre-SQL019 path; a real RPC error
  // (validation, permission) must surface, never silently retry wide.
  const msg = String(error?.message || "");
  return error?.code === "PGRST202" || error?.code === "42883"
    || /could not find the function|function .* does not exist/i.test(msg);
}
function cachedPerson(id) {
  // Last-resort name/avatar for the blocked list when the profile row is
  // not readable (post-SQL019 block wins over direct select): reuse what
  // this device already legitimately loaded, never fetch wider.
  return state.matches.find(m => m.person?.id === id)?.person
    || state.likes.find(p => p.id === id)
    || state.deck.find(p => p.id === id)
    || state.groupMembers.find(m => m.user_id === id)?.person
    || state.joinRequests.find(r => r.person?.id === id)?.person
    || null;
}
async function loadBlockedProfiles() {
  if (!state.user || state.blockedProfiles !== null) return;
  state.blockedProfiles = [];
  const ids = [...state.blockedIds];
  if (!ids.length) return;
  let rows = null;
  try {
    // SQL019: minimal own-blocked-only RPC (id/name/age/avatar).
    const { data, error } = await sb.rpc("get_blocked_profiles");
    if (!error) rows = data || [];
    else if (!rpcMissing(error)) throw error;
  } catch { rows = null; }
  if (rows === null) {
    // Pre-SQL019 fallback: direct select (019 makes this return 0 rows
    // for blocked people, which is why the RPC above is tried first).
    try {
      const { data } = await sb.from("profiles")
        .select("id,first_name,age,avatar_url").in("id", ids);
      rows = data || [];
    } catch { rows = []; }
  }
  const byId = Object.fromEntries(rows.map(p => [p.id, p]));
  state.blockedProfiles = ids.map(id => {
    const hit = byId[id] || cachedPerson(id);
    return hit ? { id, first_name: hit.first_name || "Blocked person",
                   age: hit.age, avatar_url: hit.avatar_url }
               : { id, first_name: "Blocked person" };
  });
  if (state.view === "settings") render();
}


/* Account login email + change password (own account only).
   Email comes from the Supabase auth session user — never from the
   public profile row, never shown to anyone else. Changing the
   password re-authenticates with the current password first, then
   updateUser. Passwords are never stored in state or logged. */
function passwordStrength(pw) {
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  const label = !pw ? "" : score <= 1 ? "Weak" : score === 2 ? "Okay"
    : score === 3 ? "Strong" : "Very strong";
  return { score, label };
}
function hasPasswordLogin() {
  const u = state.user || {};
  const identities = Array.isArray(u.identities) ? u.identities : [];
  if (identities.length) return identities.some(i => i.provider === "email");
  return !u.app_metadata?.provider || u.app_metadata.provider === "email";
}
function accountLoginCardHtml() {
  const email = state.user?.email || "";
  const confirmed = !!(state.user?.email_confirmed_at || state.user?.confirmed_at);
  const pwForm = !hasPasswordLogin()
    ? `<p class="note" style="text-align:left">You sign in without a password, so there is no password to change.</p>`
    : state.pwDone
    ? `<p class="note" style="text-align:left">Password changed. Use the new password next time you log in.</p>
       <button class="btn ghost" data-act="pw-open">Change password again</button>`
    : !state.pwOpen
    ? `<button class="btn ghost" data-act="pw-open">Change password</button>`
    : `<label class="field">Current password<input id="pw-current" type="password" autocomplete="current-password" placeholder="Your current password"></label>
       <label class="field">New password<input id="pw-new" type="password" autocomplete="new-password" placeholder="At least 8 characters"></label>
       <div class="pw-strength" aria-live="polite"><span class="pw-bar"><i id="pw-bar-fill"></i></span><span id="pw-strength-label"></span></div>
       <label class="field">New password again<input id="pw-confirm" type="password" autocomplete="new-password" placeholder="Same new password"></label>
       <label class="pw-check"><input id="pw-signout-others" type="checkbox"> Sign out other devices</label>
       <p class="note" style="text-align:left">Other devices stay signed in unless you choose Sign out other devices. This device stays signed in.</p>
       <p class="error" id="pw-error"></p>
       <div class="pw-actions">
         <button class="btn ghost" data-act="pw-cancel" ${state.pwBusy?"disabled":""}>Cancel</button>
         <button class="btn primary" data-act="pw-save" ${state.pwBusy?"disabled":""}>${state.pwBusy?"Changing…":"Change password"}</button>
       </div>`;
  return `<div class="card" style="margin-bottom:16px">
    <div class="group-label">Login email</div>
    <p class="account-email" data-user-content>${esc(email)}</p>
    <p class="note" style="text-align:left">${confirmed ? "Email confirmed. " : ""}Only you can see this email. Use it to log in.</p>
    ${pwForm}
  </div>`;
}
function updatePwStrength() {
  const input = $("#pw-new"), fill = $("#pw-bar-fill"), label = $("#pw-strength-label");
  if (!input || !fill || !label) return;
  const { score, label: text } = passwordStrength(input.value);
  fill.style.width = (score * 20) + "%";
  fill.dataset.score = score;
  label.textContent = text ? tr(text) : "";
}
async function changePassword() {
  if (state.pwBusy) return;
  const email = state.user?.email || "";
  const current = $("#pw-current")?.value || "";
  const next = $("#pw-new")?.value || "";
  const confirm = $("#pw-confirm")?.value || "";
  const signOutOthers = !!$("#pw-signout-others")?.checked;
  const fail = msg => { const e = $("#pw-error"); if (e) e.textContent = tr(msg); };
  if (!email) return fail("Could not read your login email. Log out and log in again.");
  if (!current) return fail("Write your current password.");
  if (next.length < 8) return fail("Password needs at least 8 characters.");
  if (passwordStrength(next).score < 2)
    return fail("Password is too weak. Make it longer, or add a number or symbol.");
  if (next === current) return fail("New password must be different from the current one.");
  if (next !== confirm) return fail("New passwords do not match.");
  // Busy in place (no re-render): typed passwords survive an error.
  state.pwBusy = true;
  const saveBtn = document.querySelector('[data-act="pw-save"]');
  const cancelBtn = document.querySelector('[data-act="pw-cancel"]');
  if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = tr("Changing…"); }
  if (cancelBtn) cancelBtn.disabled = true;
  const unlock = () => {
    state.pwBusy = false;
    if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = tr("Change password"); }
    if (cancelBtn) cancelBtn.disabled = false;
  };
  try {
    // Re-authenticate: a stolen open session alone cannot change it.
    const { error: reauthError } = await sb.auth.signInWithPassword({ email, password: current });
    if (reauthError) {
      unlock();
      return fail(/invalid|credentials/i.test(reauthError.message || "")
        ? "Current password is wrong." : (reauthError.message || "Could not check current password."));
    }
    const { error } = await sb.auth.updateUser({ password: next });
    if (error) {
      unlock();
      return fail(/same|different/i.test(error.message || "")
        ? "New password must be different from the current one."
        : /weak|short|length|characters/i.test(error.message || "")
        ? "Password is too weak. Make it longer, or add a number or symbol."
        : (error.message || "Password not changed."));
    }
    let othersNote = "";
    if (signOutOthers) {
      const { error: outError } = await sb.auth.signOut({ scope: "others" });
      if (outError) othersNote = " Other devices could not be signed out.";
    }
    state.pwBusy = false; state.pwOpen = false; state.pwDone = true;
    render();
    toast(tr("Password changed.") + (othersNote ? tr(othersNote) : ""));
  } catch {
    unlock();
    fail("Check your connection and try again.");
  }
}

/* Delete account (v39): password re-auth, then the server-side
   delete-account Edge Function (auth user deleted last, service-role
   only on the server). Legacy browser cleanup runs ONLY when the
   function is not deployed yet (404 / not found) and is reported
   honestly — it cannot remove the login. Real Edge errors never
   fall back. See DELETE_ACCOUNT_SERVER.md. */
let deleteBusy = false;
function deleteFunctionMissing(error) {
  const status = error?.context?.status || error?.status || 0;
  const msg = String(error?.message || "");
  return status === 404 || /function.*not found|not found.*function|no function/i.test(msg);
}
async function legacyDeleteAccountData() {
  const { data: files, error: listError } = await sb.storage.from("profile-photos").list(state.user.id, { limit: 1000 });
  if (listError) throw listError;
  const paths = (files || []).filter(f => f.name).map(f => `${state.user.id}/${f.name}`);
  const { data: vfiles } = await sb.storage.from("verification-live").list(state.user.id, { limit: 1000 });
  const vpaths = (vfiles || []).filter(f => f.name).map(f => `${state.user.id}/${f.name}`);
  if (vpaths.length) await sb.storage.from("verification-live").remove(vpaths);
  if (paths.length) { const { error } = await sb.storage.from("profile-photos").remove(paths); if (error) throw error; }
  const { error } = await sb.rpc("delete_my_account_data");
  if (error) throw error;
}
async function deleteAccount() {
  if (deleteBusy || !state.user) return;
  const fail = msg => { const e = $("#delete-error"); if (e) e.textContent = tr(msg); };
  if (hasPasswordLogin()) {
    const email = state.user.email || "";
    const current = $("#delete-password")?.value || "";
    if (!current) return fail("Write your current password.");
    deleteBusy = true;
    const btn = document.querySelector('[data-act="delete-confirm"]');
    if (btn) { btn.disabled = true; btn.textContent = tr("Deleting…"); }
    const { error: reauthError } = await sb.auth.signInWithPassword({ email, password: current });
    if (reauthError) {
      deleteBusy = false;
      if (btn) { btn.disabled = false; btn.textContent = tr("Delete my account"); }
      return fail(/invalid|credentials/i.test(reauthError.message || "")
        ? "Current password is wrong." : "Could not check current password.");
    }
  } else {
    deleteBusy = true;
    const btn = document.querySelector('[data-act="delete-confirm"]');
    if (btn) { btn.disabled = true; btn.textContent = tr("Deleting…"); }
  }
  try {
    const { data, error } = await sb.functions.invoke("delete-account", { body: { confirm: "DELETE" } });
    if (!error && data?.deleted) {
      await sb.auth.signOut().catch(() => {});
      deleteBusy = false;
      toast(tr("Account deleted"));
      return;
    }
    if (error && !deleteFunctionMissing(error))
      throw new Error("edge");
    // Function not deployed yet: legacy cleanup, honest result.
    await legacyDeleteAccountData();
    await sb.auth.signOut().catch(() => {});
    deleteBusy = false;
    toast(tr("Profile deleted. Login removal is finishing setup."));
  } catch {
    deleteBusy = false;
    const btn = document.querySelector('[data-act="delete-confirm"]');
    if (btn) { btn.disabled = false; btn.textContent = tr("Delete my account"); }
    fail("Could not delete. Try again.");
  }
}
function deleteAccountSheet() {
  openSheet(`<h3>Delete account?</h3>
    <p>Your profile, uploaded photos, likes, matches and messages are deleted. This cannot be undone.</p>
    ${hasPasswordLogin() ? `<label class="field">Current password<input id="delete-password" type="password" autocomplete="current-password" placeholder="Your current password"></label>` : ""}
    <p class="error" id="delete-error"></p>
    <button class="btn danger" data-act="delete-confirm">Delete my account</button>
    <button class="btn ghost" data-act="sheet-close">Keep my account</button>`);
}

function viewSettings() {
  // Account Settings page (panel row opens this).
  if (state.blockedProfiles === null) loadBlockedProfiles();
  const snoozed = snoozeActive();
  const until = snoozed ? new Date(state.profile.snoozed_until).toLocaleString(appLocale(),
    { timeZone: "Europe/Warsaw", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
  const choice = (days, label) => `<button type="button" class="chip${state.snoozeChoice===days?" on":""}"
    data-act="snooze-choice" data-value="${days}" aria-pressed="${state.snoozeChoice===days}">${label}</button>`;
  const blocked = state.blockedProfiles || [];
  return `<main class="screen settings-screen">
    <div class="topbar"><button class="icon-btn" data-act="settings-back" aria-label="Back">←</button>
      ${logo(true)}<span style="width:46px"></span></div>
    <h2 class="account-title">Account Settings</h2>
    ${setupBanner()}
    ${accountStatusCardHtml()}
    ${accountLoginCardHtml()}
    <div class="card">
      <div class="group-label">Snooze</div>
      ${snoozed
        ? `<p class="note" style="text-align:left">Snoozed until ${esc(until)}. Chats and groups still work.</p>
           <button class="btn primary" data-act="snooze-wake">Wake up now</button>`
        : `<p class="note" style="text-align:left">Hide from Swipe and Likes for a while. Chats and groups still work.</p>
           <div class="chips snooze-choices">${choice(1,"1 day")}${choice(3,"3 days")}${choice(7,"1 week")}${choice(30,"1 month")}</div>
           <button class="btn primary" data-act="snooze-confirm" ${state.snoozeChoice?"":"disabled"}>Snooze</button>`}
      ${state.settingsFieldsMissing ? `<p class="note" style="text-align:left">Snooze is finishing setup.</p>` : ""}
    </div>
    <div class="card" style="margin-top:16px">
      <div class="group-label">Blocked people</div>
      ${blocked.length ? blocked.map(person => `<div class="blocked-row">${thumb(person)}
        <span class="blocked-name" data-user-content>${esc(person.first_name || "Blocked person")}${person.age ? `, ${esc(person.age)}` : ""}</span>
        <button class="btn ghost small" data-act="unblock" data-id="${esc(person.id)}">Unblock</button></div>`).join("")
        : `<p class="note" style="text-align:left">Nobody blocked.</p>`}
    </div>
    <div class="card" style="margin-top:16px">
      <button class="menu-row" data-act="hints-replay">Replay hints <span class="chev">›</span></button>
    </div>
    <div class="card" style="margin-top:16px">
      <button class="menu-row" data-act="logout">Log out <span class="chev">›</span></button>
    </div>
    <div class="card account-danger" style="margin-top:16px">
      <button class="menu-row danger" data-act="delete-account">Delete account</button>
    </div></main>`;
}
const editState = {};
function initEdit() {
  const p = state.profile || {};
  editState.e_gender = p.gender || "";
  editState.e_looking = [...(p.looking_for || [])];
  editState.e_intention = p.intention || "";
  editState.e_interests = interestsOf(p);
  editState.e_languages = Array.isArray(p.languages) ? [...p.languages] : [];
  editState.e_prompts = Array.isArray(p.prompts) ? p.prompts.map(x => ({...x})) : [];
  editState.draft = {
    first_name: p.first_name || "", location: p.location || "",
    bio: p.bio || "", studies_work: p.studies_work || "",
    date_of_birth: p.date_of_birth || "", headline: p.headline || "",
    education: p.education || "", height_cm: p.height_cm || "",
    show_height: !!p.show_height, show_star: !!p.show_star,
    summary_text: p.summary_text || "", summary_visible: !!p.summary_visible,
  };
}
function captureEditFields() {
  if (!editState.draft) initEdit();
  const d = editState.draft;
  const get = (id, key) => { if ($(id)) d[key] = $(id).value; };
  get("#e-name","first_name"); get("#e-city","location"); get("#e-bio","bio");
  get("#e-work","studies_work"); get("#e-headline","headline");
  get("#e-education","education"); get("#e-height","height_cm");
  get("#e-summary","summary_text");
  if ($("#e-day")) d.date_of_birth = readDob("e");
  document.querySelectorAll("[data-prompt-answer]").forEach(input => {
    const item = editState.e_prompts.find(x => x.prompt === input.dataset.promptAnswer);
    if (item) item.answer = input.value;
  });
}
async function loadMyPhotos() {
  if (!state.user) return;
  let { data, error } = await sb.from("profile_photos")
    .select("id,storage_path,url,position,is_primary,slot")
    .eq("user_id", state.user.id).order("position").order("created_at");
  if (error && /slot|column|schema cache/i.test(error.message || "")) {
    ({ data, error } = await sb.from("profile_photos")
      .select("id,storage_path,url,position,is_primary")
      .eq("user_id", state.user.id).order("position").order("created_at"));
  }
  state.myPhotos = error ? [] : normalizePhotoSlots(data || []);
  state.myPhotosLoaded = true;
  if (state.view === "edit") render();
}
function normalizePhotoSlots(rows) {
  // Old uploads could leave several rows at slot/position 0 (registration
  // always inserted position 0). Keep unique valid slots, move duplicates
  // to the first free slot so every photo is visible and addable slots work.
  const seenUrl = new Set(), out = [];
  const sorted = [...rows].sort((a,b) =>
    (b.is_primary - a.is_primary) || ((a.slot ?? a.position ?? 9) - (b.slot ?? b.position ?? 9))
    || String(a.created_at || "").localeCompare(String(b.created_at || "")));
  for (const ph of sorted) {
    const key = ph.storage_path || ph.url;
    // A row with no usable path rendered as a blank filled slot while the
    // counter said 6 of 6 (founder screenshot: empty Travel, filled You).
    // Drop it here so count, grid and drag order always agree.
    if (!key || seenUrl.has(key)) continue;
    seenUrl.add(key);
    out.push({ ...ph });
    if (out.length === 6) break;
  }
  // Compact: order is the slot. Gaps (add at Travel with 3 photos, a
  // dropped broken row) close up, empties only after the last photo —
  // same rule Delete-renumber and the SQL019 reorder RPC already apply.
  out.forEach((ph, i) => { ph.slot = i; ph.position = i; ph.is_primary = i === 0; });
  return out;
}
async function ensureMainPhotoRow() {
  // Accounts from the old app may have avatar_url but no profile_photos row.
  // Materialize it as slot 0 so adding a 2nd photo cannot replace the main.
  if (state.myPhotos.some(ph => ph.slot === 0) || !state.profile?.avatar_url) return;
  const url = state.profile.avatar_url;
  const marker = "/profile-photos/";
  const path = photoPath(url) || `${state.user.id}/main.jpg`;
  let { data, error } = await sb.from("profile_photos")
    .insert({ user_id: state.user.id, storage_path: path, url: path, position: 0, is_primary: true, slot: 0 })
    .select("id,storage_path,url,position,is_primary").single();
  if (error && /slot|column|schema cache/i.test(error.message || "")) {
    ({ data, error } = await sb.from("profile_photos")
      .insert({ user_id: state.user.id, storage_path: path, url: path, position: 0, is_primary: true })
      .select("id,storage_path,url,position,is_primary").single());
  }
  if (error) throw error;
  state.myPhotos.push({ ...data, slot: 0 });
}
function photoAtSlot(slot) {
  return state.myPhotos.find(ph => (ph.slot ?? ph.position) === slot)
    || (slot === 0 && !state.myPhotos.length && state.profile?.avatar_url
      ? { id: null, url: state.profile.avatar_url, position: 0, is_primary: true, slot: 0 } : null);
}
function editChapterDone(chapter) {
  const p = state.profile || {}, d = editState.draft || {};
  if (chapter === "basics") return !!(d.first_name && d.location && ageFromDob(d.date_of_birth) !== null && (state.myPhotos.length || p.avatar_url));
  if (chapter === "looking") return !!(editState.e_intention && (editState.e_looking||[]).length);
  if (chapter === "interests") return (editState.e_interests||[]).length > 0;
  if (chapter === "about") return !!(d.headline || d.bio || d.studies_work || d.education || (editState.e_languages||[]).length || d.height_cm);
  if (chapter === "prompts") return (editState.e_prompts||[]).some(x => x.answer?.trim()) || !!d.summary_text;
  if (chapter === "verification") return !!p.verified;
  return false;
}
function photosGridHtml() {
  const count = state.myPhotos.length || (state.profile?.avatar_url ? 1 : 0);
  return `<div class="group-label">Photos</div>
    <p class="note" style="text-align:left">${count} of 6 · 4–6 best</p>
    <div class="photo-grid" id="photo-grid">${PHOTO_SLOTS.map((label, slot) => {
      const ph = photoAtSlot(slot);
      return ph
        ? `<button type="button" class="photo-slot filled" data-act="photo-menu" data-slot="${slot}" aria-label="${label} photo">
            ${photoImg(ph.storage_path || ph.url, "", "card")}<span${["Full","Activity"].includes(label) ? ` data-i18n-key="${label} [[photo]]"` : ""}>${label}${slot === 0 ? " · Main" : ""}</span></button>`
        : `<button type="button" class="photo-slot" data-act="photo-add" data-slot="${slot}" aria-label="Add ${label} photo">
            <b>＋</b><span${["Full","Activity"].includes(label) ? ` data-i18n-key="${label} [[photo]]"` : ""}>${label}</span></button>`;
    }).join("")}</div>
    <input id="r-photo" type="file" accept="image/*,.heic,.heif,.avif,.gif,.bmp,.tif,.tiff,.jfif,.jxl,.svg" class="file-hidden" aria-label="Choose photo">`;
}

const VERIFY_POSES = ["Look at the camera and smile","Turn your head a little left","Turn your head a little right","Raise one hand near your face","Look up, then at the camera"];
function cleanupVerification() {
  const v = state.verification; if (!v) return;
  v.stream?.getTracks?.().forEach(t => t.stop()); v.stream = null;
  if (v.url?.startsWith("blob:")) URL.revokeObjectURL(v.url);
  v.blob = null; v.url = ""; if (v.stage !== "idle") v.stage = "idle";
}
async function loadVerification() {
  const v = state.verification;
  if (!sb || !state.user || v.loading) return;
  v.loading = true;
  const { data, error } = await sb.from("verification_requests")
    .select("id,status,pose,main_photo_url,created_at,decided_at,decision_reason")
    .eq("user_id", state.user.id).order("created_at", { ascending:false }).limit(1).maybeSingle();
  v.loading = false; v.loaded = true;
  if (error) { v.setupMissing = /relation|table|schema cache|does not exist/i.test(error.message || ""); v.request = null; }
  else { v.setupMissing = false; v.request = data || null; }
  if (state.view === "edit" && state.editChapter === "verification") render();
}
function verificationStatus() {
  const v = state.verification, r = v.request;
  if (state.profile?.verified) return "approved";
  if (r?.status === "pending") return "pending";
  if (r?.status === "approved") return "paused";
  if (r?.status === "rejected") return "rejected";
  return "none";
}
function verificationHtml() {
  const v = state.verification, status = verificationStatus();
  if (!v.loaded && !v.loading) loadVerification();
  if (v.stage === "camera") return `<div class="verify-box verify-stage">
    <div class="big">Live photo</div><p class="note verify-pose">${esc(v.pose)}</p>
    <video id="verify-video" class="verify-video" autoplay playsinline muted aria-label="Live camera"></video>
    ${v.error ? `<p class="error">${esc(v.error)}</p>` : ""}
    <div class="crop-actions"><button class="btn ghost" data-act="verify-cancel">Cancel</button>
    <button class="btn primary" data-act="verify-capture">Take live photo</button></div></div>`;
  if (v.stage === "preview") return `<div class="verify-box verify-stage">
    <div class="big">Check your live photo</div><p class="note verify-pose">${esc(v.pose)}</p>
    <img class="verify-video" src="${esc(v.url)}" alt="">
    ${v.error ? `<p class="error">${esc(v.error)}</p>` : ""}
    <div class="crop-actions"><button class="btn ghost" data-act="verify-retake">Retake</button>
    <button class="btn primary" data-act="verify-submit" ${v.busy ? "disabled" : ""}>${v.busy ? "Sending…" : "Send for checking"}</button></div></div>`;
  const statusHtml = status === "approved"
    ? `<div class="empty"><div class="big">Verified photo ✓</div><p class="note">Badge matches main photo. Changing main photo pauses the badge until checked.</p></div>`
    : status === "pending"
    ? `<div class="empty"><div class="big">Checking your live photo</div><p class="note">No badge yet. We compare it with your main photo, then delete the live photo after the decision.</p>
       <button class="btn ghost" data-act="verify-withdraw">Withdraw request</button></div>`
    : status === "paused"
    ? `<div class="empty"><div class="big">Badge paused</div><p class="note">Your main photo changed. Verify again so the badge can return.</p></div>`
    : status === "rejected"
    ? `<div class="empty"><div class="big">Not verified yet</div><p class="note">The live photo did not match clearly. Try again in good light.</p></div>`
    : `<div class="empty"><div class="big">Not verified yet</div><p class="note">Optional, but strongly recommended. People trust a verified photo.</p></div>`;
  if (status === "approved" || status === "pending") return statusHtml;
  return `${statusHtml}<div class="verify-box">
    <p class="note">Live camera only — no gallery. We ask for a pose, compare the live photo with your main photo, and delete the live photo after the decision. It is never shown on your profile.</p>
    <label class="verify-consent"><input type="checkbox" id="verify-consent" ${v.consent ? "checked" : ""}>
      <span>I agree Chance may process this live photo, including face comparison, only to verify my main photo. I can withdraw before a decision.</span></label>
    ${v.setupMissing ? `<div class="setup-banner" style="margin:0">Chance is finishing setup. Verification sends after setup.</div>` : ""}
    ${v.error ? `<p class="error">${esc(v.error)}</p>` : ""}
    <button class="btn primary" data-act="verify-start" ${v.consent && !v.setupMissing ? "" : "disabled"}>Start live photo</button></div>`;
}
async function startVerificationCamera() {
  const v = state.verification; v.error = "";
  if (!v.consent) { v.error = "Agree first, then start."; render(); return; }
  if (!navigator.mediaDevices?.getUserMedia) { v.error = "Camera is not available in this browser."; render(); return; }
  v.pose = VERIFY_POSES[Math.floor(Math.random() * VERIFY_POSES.length)];
  try {
    v.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
    v.stage = "camera"; render();
    requestAnimationFrame(() => { const el = $("#verify-video"); if (el) { el.srcObject = v.stream; el.play?.().catch(()=>{}); } });
  } catch { v.error = "Camera permission was not given. Allow camera, then try again."; render(); }
}
async function captureVerification() {
  const v = state.verification, video = $("#verify-video");
  if (!video?.videoWidth) { v.error = "Camera is still starting. Wait a second."; render(); return; }
  const scale = Math.min(1, 900 / video.videoWidth);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(video.videoWidth * scale); canvas.height = Math.round(video.videoHeight * scale);
  canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
  v.blob = await new Promise(res => canvas.toBlob(res, "image/jpeg", 0.9));
  if (!v.blob) { v.error = "Photo could not be taken. Try again."; render(); return; }
  v.stream?.getTracks?.().forEach(t => t.stop()); v.stream = null;
  if (v.url?.startsWith("blob:")) URL.revokeObjectURL(v.url);
  v.url = URL.createObjectURL(v.blob); v.stage = "preview"; v.error = ""; render();
}
async function submitVerification() {
  const v = state.verification;
  if (!v.blob || v.busy) return;
  v.busy = true; v.error = ""; render();
  const path = `${state.user.id}/${crypto.randomUUID ? crypto.randomUUID() : Date.now()}.jpg`;
  let uploaded = false;
  try {
    const up = await sb.storage.from("verification-live").upload(path, v.blob, { contentType: "image/jpeg", upsert: false });
    if (up.error) throw up.error; uploaded = true;
    const { data, error } = await sb.from("verification_requests").insert({
      user_id: state.user.id, storage_path: path, pose: v.pose,
      main_photo_url: photoPath(state.profile?.avatar_url) || state.profile?.avatar_url || null,
      consent_at: new Date().toISOString(), consent_version: "live-photo-v1",
    }).select("id,status,pose,main_photo_url,created_at,decided_at,decision_reason").single();
    if (error) throw error;
    v.request = data; cleanupVerification(); v.loaded = true; render();
    toast("Live photo sent for checking");
  } catch (e) {
    if (uploaded) await sb.storage.from("verification-live").remove([path]).catch(()=>{});
    v.setupMissing = /bucket|relation|table|schema cache|does not exist/i.test(e.message || "");
    v.error = v.setupMissing ? "Chance is finishing setup. Verification sends after setup." : (e.message || "Could not send. Try again.");
    render();
  } finally { v.busy = false; if (state.view === "edit") render(); }
}
async function withdrawVerification() {
  const v = state.verification, r = v.request;
  if (!r || r.status !== "pending") return;
  try {
    const { data: row } = await sb.from("verification_requests").select("storage_path").eq("id", r.id).maybeSingle();
    if (row?.storage_path) await sb.storage.from("verification-live").remove([row.storage_path]);
    const { error } = await sb.from("verification_requests").delete().eq("id", r.id).eq("status", "pending");
    if (error) throw error;
    v.request = null; v.consent = false; render(); toast("Verification withdrawn");
  } catch (e) { toast(e.message || "Could not withdraw. Try again."); }
}
function viewEdit() {
  const p = state.profile;
  if (!editState.draft) initEdit();
  if (!state.myPhotosLoaded) loadMyPhotos();
  const d = editState.draft, chapter = state.editChapter;
  if (!chapter) {
    const rows = [["basics","Basics"],["looking","Looking for"],["interests","Interests"],
      ["about","About"],["prompts","Prompts"],["verification","Verification"]];
    return `<main class="reg">
      <button class="back" data-act="settings-back2">← Settings</button>
      <h2>Edit Profile</h2>
      <div class="group-label">Complete your profile</div>
      <div class="card edit-chapters">${rows.map(([id,label]) =>
        `<button class="menu-row edit-chapter-row" data-act="edit-chapter" data-value="${id}">
          <span>${label}</span><span class="edit-chapter-mark" aria-hidden="true">${editChapterDone(id) ? "✓" : "＋"}</span></button>`).join("")}
      </div></main>`;
  }
  let body = "", title = "";
  if (chapter === "basics") {
    title = "Basics";
    body = `${state.crop?.url ? cropHtml("") : photosGridHtml()}
      <label class="field">Name<input id="e-name" maxlength="40" value="${esc(d.first_name)}"></label>
      <div class="group-label">Date of birth</div>${dobFields("e", d.date_of_birth === "invalid" ? "" : d.date_of_birth)}
      <label class="field">City<input id="e-city" maxlength="80" value="${esc(d.location)}"></label>
      <div class="group-label">I am</div>${chipRow("e_gender", GENDERS, editState.e_gender)}`;
  } else if (chapter === "looking") {
    title = "Looking for";
    body = `<div class="group-label">Looking for</div>${chipRow("e_looking", LOOKING, editState.e_looking, true)}
      <div class="group-label">What are you looking for?</div>${chipRow("e_intention", INTENTIONS, editState.e_intention)}`;
  } else if (chapter === "interests") {
    title = "Interests";
    body = `<div class="group-label">Pick your interests</div>${chipRow("e_interests", INTERESTS, editState.e_interests, true)}`;
  } else if (chapter === "about") {
    title = "About";
    const star = starSignOf(d.date_of_birth);
    body = `${state.editFieldsMissing ? `<div class="setup-banner" style="margin:0">Chance is finishing setup. About details save after setup.</div>` : ""}
      <label class="field">Headline<input id="e-headline" maxlength="80" value="${esc(d.headline)}" placeholder="Coffee, walks, good talks"></label>
      <label class="field">About you<textarea id="e-bio" maxlength="500">${esc(d.bio)}</textarea></label>
      <label class="field">Studies or work<input id="e-work" maxlength="120" value="${esc(d.studies_work)}"></label>
      <label class="field">Education<select id="e-education">
        <option value="">Choose</option>${EDUCATION_LEVELS.map(x =>
          `<option value="${esc(x)}" ${d.education === x ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></label>
      <div class="group-label">Languages</div>${chipRow("e_languages", PROFILE_LANGUAGES, editState.e_languages, true)}
      <label class="field">Height (cm)<input id="e-height" type="number" min="120" max="230" inputmode="numeric" value="${esc(d.height_cm)}" placeholder="175"></label>
      <div class="switch-row"><span>Show height</span>
        <button class="switch${d.show_height ? " on" : ""}" data-act="edit-toggle" data-value="show_height" aria-label="Show height" aria-pressed="${!!d.show_height}"><i></i></button></div>
      ${star ? `<div class="kv"><b>Star sign</b><span>${esc(star)}</span></div>` : ""}
      <div class="switch-row"><span>Show star sign</span>
        <button class="switch${d.show_star ? " on" : ""}" data-act="edit-toggle" data-value="show_star" aria-label="Show star sign" aria-pressed="${!!d.show_star}"><i></i></button></div>`;
  } else if (chapter === "prompts") {
    title = "Prompts";
    const chosen = editState.e_prompts || [];
    body = `${state.editFieldsMissing ? `<div class="setup-banner" style="margin:0">Chance is finishing setup. Prompts save after setup.</div>` : ""}
      <div class="group-label">Choose 3 prompts</div>
      <div class="chips">${PROMPTS.map(prompt => {
        const on = chosen.some(x => x.prompt === prompt);
        return `<button type="button" class="chip${on ? " on" : ""}" data-act="prompt-toggle" data-value="${esc(prompt)}" aria-pressed="${on}">${esc(prompt)}</button>`;
      }).join("")}</div>
      ${chosen.map(item => `<label class="field">${esc(item.prompt)}
        <textarea maxlength="200" data-prompt-answer="${esc(item.prompt)}" placeholder="Your answer">${esc(item.answer || "")}</textarea></label>`).join("")}
      <div class="group-label">What I'm looking for</div>
      <label class="field">Summary<textarea id="e-summary" maxlength="240" placeholder="A short summary you approve">${esc(d.summary_text)}</textarea></label>
      <div class="crop-actions">
        <button class="btn ghost small" data-act="summary-generate">Make summary</button>
        <button class="btn ghost small" data-act="summary-approve">Approve</button>
        <button class="btn ghost small" data-act="summary-hide"${d.summary_visible ? "" : ' data-i18n-key="Hidden [[summary]]"'}>${d.summary_visible ? "Hide" : "Hidden"}</button>
      </div>`;
  } else {
    title = "Verification";
    body = verificationHtml();
  }
  const verifyStage = chapter === "verification" && ["camera","preview"].includes(state.verification.stage);
  return `<main class="reg${verifyStage ? " reg-verify" : ""}">
    <button class="back" data-act="edit-chapters">← Edit Profile</button>
    <h2>${title}</h2>${body}
    <p class="error" id="e-error"></p>
    ${chapter !== "verification" ? `<button class="btn primary" data-act="edit-save">Save</button>` : ""}
  </main>`;
}
async function syncPhotoOrder() {
  const ordered = [...state.myPhotos].sort((a,b) => (a.slot ?? a.position) - (b.slot ?? b.position));
  // SQL019: unique (user_id, slot) makes separate slot swaps collide, so
  // Make-main / Move / Delete-renumber go through one transaction that
  // parks slots at NULL, reassigns 0..n-1 and syncs avatar_url (pausing
  // the verified badge only if the main path really changed).
  if (ordered.length && ordered.every(ph => ph.id)) {
    const { error } = await sb.rpc("chance_reorder_my_photos",
      { p_photo_ids: ordered.map(ph => ph.id) });
    if (!error) {
      ordered.forEach((ph, i) => { ph.slot = i; ph.position = i; ph.is_primary = i === 0; });
      const mainPath = ordered[0].storage_path || photoPath(ordered[0].url) || ordered[0].url;
      if (state.profile) state.profile.avatar_url = mainPath;
      return;
    }
    if (!rpcMissing(error)) throw error;
    // Pre-SQL019: fall through to the legacy per-row updates below.
  }
  for (let i = 0; i < ordered.length; i++) {
    const ph = ordered[i];
    const fields = { position: ph.slot ?? i, is_primary: (ph.slot ?? i) === 0 };
    let { error } = await sb.from("profile_photos").update({ ...fields, slot: ph.slot ?? i }).eq("id", ph.id);
    if (error && /slot|column|schema cache/i.test(error.message || ""))
      ({ error } = await sb.from("profile_photos").update(fields).eq("id", ph.id));
    if (error) throw error;
    Object.assign(ph, fields);
  }
  const main = ordered.find(ph => (ph.slot ?? ph.position) === 0);
  if (main) {
    const mainPath = main.storage_path || photoPath(main.url) || main.url;
    const { error } = await sb.from("profiles").update({ avatar_url: mainPath }).eq("id", state.user.id);
    if (error) throw error;
    state.profile.avatar_url = mainPath;
  }
}
async function saveCropPhoto(btn) {
  const c = state.crop; if (!c?.target) return;
  if ((c.warnings || []).length && !c.warningsOk) return toast("Check the photo warning first.");
  const slot = c.target.slot, replace = state.myPhotos.find(ph => ph.id === c.target.replaceId);
  if (slot === 0 && state.profile?.verified && replace?.url !== state.profile.avatar_url) {
    // verified-main change was confirmed in the menu/choose flow
  }
  btn.disabled = true;
  let path = "", inserted = null, stage = "upload";
  try {
    if (slot !== 0) { stage = "main photo"; await ensureMainPhotoRow(); stage = "upload"; }
    const blob = await croppedBlob(); if (!blob) throw new Error("Could not save photo.");
    path = `${state.user.id}/${crypto.randomUUID()}.jpg`;
    const { error: upErr } = await sb.storage.from("profile-photos")
      .upload(path, blob, { contentType: "image/jpeg", upsert: false });
    if (upErr) throw upErr;
    const row = { user_id: state.user.id, storage_path: path, url: path,
      position: slot, is_primary: slot === 0, slot };
    stage = "save photo";
    if (replace?.id) {
      // SQL019: replace updates the row in place (unique slot + 6-cap
      // block insert-first replace; main replace pauses verified badge
      // and syncs avatar_url server-side). Old file removed after.
      const { error: rpcErr } = await sb.rpc("chance_replace_my_photo",
        { p_photo_id: replace.id, p_storage_path: path });
      if (!rpcErr) {
        const oldPath = replace.storage_path;
        replace.storage_path = path; replace.url = path;
        inserted = replace;
        if (oldPath && oldPath !== path)
          await sb.storage.from("profile-photos").remove([oldPath]).catch(() => {});
        stage = "photo order";
        await syncPhotoOrder();
        if (c.url.startsWith("blob:")) URL.revokeObjectURL(c.url);
        state.crop = null;
        await loadProfile(); render(); toast("Photo saved");
        if (slot === 0 && state.profile?.verified === false) loadDeck();
        return;
      }
      if (!rpcMissing(rpcErr)) throw rpcErr;
      // Pre-SQL019: legacy insert-new-then-delete-old below.
    }
    let { data: ins, error } = await sb.from("profile_photos").insert(row)
      .select("id,storage_path,url,position,is_primary").single();
    if (error && /slot|column|schema cache/i.test(error.message || "")) {
      const { slot: _slot, ...oldRow } = row;
      ({ data: ins, error } = await sb.from("profile_photos").insert(oldRow)
        .select("id,storage_path,url,position,is_primary").single());
    }
    if (error) throw error;
    inserted = ins; inserted.slot = slot;
    if (replace) {
      state.myPhotos = state.myPhotos.filter(ph => ph.id !== replace.id);
      await sb.from("profile_photos").delete().eq("id", replace.id);
      if (replace.storage_path) await sb.storage.from("profile-photos").remove([replace.storage_path]);
    }
    state.myPhotos.push(inserted);
    stage = "photo order";
    await syncPhotoOrder();
    if (c.url.startsWith("blob:")) URL.revokeObjectURL(c.url);
    state.crop = null;
    await loadProfile(); render(); toast("Photo saved");
    if (slot === 0 && state.profile?.verified === false) loadDeck();
  } catch (e) {
    // Only clean the file when no row was saved; deleting it after a
    // successful insert would leave a broken photo row behind.
    if (path && !inserted) await sb.storage.from("profile-photos").remove([path]).catch(() => {});
    if (inserted) { state.crop = null; await loadMyPhotos(); render(); }
    const detail = [e?.code, e?.message].filter(Boolean).join(": ").slice(0, 160);
    console.error("[Chance photo]", { stage, code: e?.code, message: e?.message });
    toast(detail ? `Photo not saved (${stage} ${detail}).` : "Could not save photo.");
    btn.disabled = false;
  }
}

/* Drag photos by hand (founder request v34): long-press a filled slot
   (touch or mouse), drag, others slide to preview the new order, drop
   saves via syncPhotoOrder (SQL019 RPC, legacy fallback). A normal tap
   still opens the photo menu; movement before the long-press cancels so
   page scroll keeps working. */
let photoDrag = null, photoDragSuppressUntil = 0, pendingPhotoOrder = null;
let photoOrderSaveSeq = 0, photoOrderSaveChain = Promise.resolve();
function photoOrderIds() {
  return [...state.myPhotos].sort((a,b) => (a.slot ?? a.position) - (b.slot ?? b.position)).map(ph => ph.id);
}
function clearPhotoDragTransforms(d) {
  // v35: drop must settle in the same frame. Inline FLIP transforms,
  // fixed size and dragging classes never survive pointerup/cancel —
  // before, they stayed on screen until the network save + reload
  // finished, so cards overlapped/misaligned for seconds (screenshot).
  d.grid?.classList.remove("dragging");
  d.grid?.querySelectorAll(".photo-slot").forEach(x => {
    x.classList.remove("dragging");
    x.style.transform = ""; x.style.width = ""; x.style.height = "";
    x.style.transition = "none";
  });
}
function applyPhotoOrder(ids) {
  const byId = new Map(state.myPhotos.map(ph => [ph.id, ph]));
  const ordered = ids.map(id => byId.get(id)).filter(Boolean);
  if (ordered.length !== state.myPhotos.length) throw new Error("Photo order changed. Try again.");
  ordered.forEach((ph, i) => { ph.slot = i; ph.position = i; ph.is_primary = i === 0; });
  state.myPhotos = ordered;
  captureEditFields();
  render(); // instant snap to final slots, before any network await
  const seq = ++photoOrderSaveSeq;
  // Save in background, serialized so rapid drops cannot race; each
  // sync reads the latest state, only the newest save reports/reverts.
  photoOrderSaveChain = photoOrderSaveChain.catch(() => {}).then(() => syncPhotoOrder());
  return photoOrderSaveChain.then(
    () => { if (seq === photoOrderSaveSeq) toast("Photo order saved"); },
    async e => {
      if (seq !== photoOrderSaveSeq) return;
      await loadMyPhotos(); render();
      toast(e.message || "Could not save photo order.");
    });
}
function dropPhotoOrder(ids) {
  const before = photoOrderIds();
  captureEditFields();
  if (ids.join() === before.join()) { render(); return; }
  // Verified badge: any drop that changes who is main needs the warning.
  if (state.profile?.verified && ids[0] !== before[0]) {
    pendingPhotoOrder = ids;
    render(); // settle back to the true order first, then warn
    openSheet(`<h3>Change main photo?</h3>
      <p>New main must match verified live photo. Badge pauses until checked.</p>
      <button class="btn primary" data-act="photo-drag-confirm">Change anyway</button>
      <button class="btn ghost" data-act="sheet-close">Keep main</button>`);
    return;
  }
  applyPhotoOrder(ids); // optimistic render now, save in background
}
document.addEventListener("pointerdown", e => {
  const el = e.target.closest?.(".photo-slot.filled[data-slot]");
  if (!el || photoDrag || e.button > 0) return;
  const slot = Number(el.dataset.slot), ph = photoAtSlot(slot);
  if (!ph?.id || state.myPhotos.length < 2) return;
  const grid = el.closest(".photo-grid"); if (!grid) return;
  const d = { el, grid, slot, id: ph.id, pointerId: e.pointerId,
    startX: e.clientX, startY: e.clientY, active: false, timer: 0,
    order: [...grid.querySelectorAll(".photo-slot.filled")], rects: null };
  photoDrag = d;
  d.timer = setTimeout(() => {
    if (photoDrag !== d) return;
    d.active = true;
    d.rects = d.order.map(x => { const r = x.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height }; });
    el.classList.add("dragging"); grid.classList.add("dragging");
    el.style.width = d.rects[slot].width + "px"; el.style.height = d.rects[slot].height + "px";
    try { el.setPointerCapture(d.pointerId); } catch {}
    navigator.vibrate?.(15);
  }, 320);
});
document.addEventListener("pointermove", e => {
  const d = photoDrag; if (!d || e.pointerId !== d.pointerId) return;
  if (!d.active) {
    if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 10) {
      clearTimeout(d.timer); photoDrag = null; // scroll / tap, not a drag
    }
    return;
  }
  e.preventDefault();
  const dx = e.clientX - d.startX, dy = e.clientY - d.startY;
  d.el.style.transform = `translate(${dx}px,${dy}px) scale(1.04)`;
  // Which slot centre is the pointer nearest? That is the drop index.
  let target = d.order.indexOf(d.el), best = Infinity;
  d.rects.forEach((r, i) => {
    const dist = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
    if (dist < best) { best = dist; target = i; }
  });
  const cur = d.order.indexOf(d.el);
  if (target !== cur) {
    d.order.splice(cur, 1); d.order.splice(target, 0, d.el);
    // Slide the others to their preview slots (transform only, smooth).
    d.order.forEach((x, i) => {
      if (x === d.el) return;
      const from = d.rects[Number(x.dataset.slot)], to = d.rects[i];
      x.style.transform = `translate(${to.left - from.left}px,${to.top - from.top}px)`;
    });
  }
}, { passive: false });
function endPhotoDrag(e, cancelled) {
  const d = photoDrag; if (!d || (e && e.pointerId !== d.pointerId)) return;
  clearTimeout(d.timer); photoDrag = null;
  if (!d.active) return; // plain tap: click opens the menu as before
  photoDragSuppressUntil = Date.now() + 400;
  const ids = d.order.map(x => photoAtSlot(Number(x.dataset.slot))?.id).filter(Boolean);
  clearPhotoDragTransforms(d);
  if (cancelled) { captureEditFields(); render(); return; }
  dropPhotoOrder(ids);
}
document.addEventListener("pointerup", e => endPhotoDrag(e, false));
document.addEventListener("pointercancel", e => endPhotoDrag(e, true));
document.addEventListener("touchmove", e => { if (photoDrag?.active) e.preventDefault(); },
  { passive: false });
document.addEventListener("contextmenu", e => {
  if (e.target.closest?.(".photo-slot.filled")) e.preventDefault();
});
function photoMenuSheet(slot) {
  const ph = photoAtSlot(slot); if (!ph) return;
  editState.photoSlot = slot;
  openSheet(`<h3${["Full","Activity"].includes(PHOTO_SLOTS[slot]) ? ` data-i18n-key="${PHOTO_SLOTS[slot]} [[photo]]"` : ""}>${PHOTO_SLOTS[slot]}${slot === 0 ? " · Main" : ""}</h3>
    ${slot !== 0 ? `<button class="menu-row" data-act="photo-make-main" data-slot="${slot}">Make main</button>` : ""}
    <button class="menu-row" data-act="photo-recrop" data-slot="${slot}">Re-crop</button>
    <button class="menu-row" data-act="photo-replace" data-slot="${slot}">Replace</button>
    <button class="menu-row danger" data-act="photo-delete" data-slot="${slot}">Delete photo</button>
    <button class="btn ghost" data-act="sheet-close">Cancel</button>`);
}
function confirmVerifiedMain(nextAct, slot, dir = null) {
  if (!state.profile?.verified) return false;
  const deleting = nextAct === "photo-delete";
  openSheet(`<h3>${deleting ? "Delete main photo?" : "Change main photo?"}</h3>
    <p>New main must match verified live photo. Badge pauses until checked.</p>
    <button class="btn ${deleting ? "danger" : "primary"}" data-act="${nextAct}" data-slot="${slot}"${dir !== null ? ` data-dir="${dir}"` : ""} data-confirmed="1">${deleting ? "Delete anyway" : "Change anyway"}</button>
    <button class="btn ghost" data-act="sheet-close">Keep main</button>`);
  return true;
}
async function saveEdit(btn) {
  captureEditFields();
  const p = state.profile, err = $("#e-error"), d = editState.draft;
  const age = ageFromDob(d.date_of_birth);
  const fields = {
    id: state.user.id,
    first_name: d.first_name.trim(), location: d.location.trim(),
    bio: d.bio.trim() || null,
    gender: editState.e_gender ?? p.gender,
    looking_for: editState.e_looking ?? p.looking_for,
    intention: editState.e_intention ?? p.intention,
    interests: editState.e_interests ?? interestsOf(p),
    studies_work: d.studies_work.trim() || null,
  };
  if (!d.date_of_birth || d.date_of_birth === "invalid" || age === null)
    return err.textContent = "Write your date of birth as dd/mm/yyyy.";
  if (age < 18) return err.textContent = "Chance is 18+ only.";
  if (age > 100) return err.textContent = "Check your date of birth.";
  fields.date_of_birth = d.date_of_birth; fields.age = age;
  if (!fields.first_name || !fields.location) return err.textContent = "Name and city are needed.";
  if (!fields.gender || !(fields.looking_for||[]).length) return err.textContent = "Choose I am and Looking for.";
  if (!fields.intention) return err.textContent = "Choose what you are looking for.";
  if (!(fields.interests||[]).length) return err.textContent = "Pick at least one interest.";
  const height = d.height_cm === "" ? null : Number(d.height_cm);
  if (height !== null && (!Number.isFinite(height) || height < 120 || height > 230))
    return err.textContent = "Height should be 120–230 cm.";
  if (!state.editFieldsMissing) {
    Object.assign(fields, {
      headline: d.headline.trim() || null, education: d.education || null,
      languages: editState.e_languages || [], height_cm: height,
      show_height: !!d.show_height, show_star: !!d.show_star,
      prompts: (editState.e_prompts || []).filter(x => x.answer?.trim())
        .map(x => ({ prompt: x.prompt, answer: x.answer.trim().slice(0, 200) })).slice(0, 3),
      summary_text: d.summary_text.trim() || null,
      summary_visible: !!d.summary_visible && !!d.summary_text.trim(),
    });
  }
  btn.disabled = true;
  try {
    const error = await saveProfileFields(fields);
    if (error) throw error;
    await loadProfile();
    initEdit();
    state.editChapter = null; render(); toast("Profile saved");
    loadDeck();
  } catch (e) {
    err.textContent = e.message || "Could not save."; btn.disabled = false;
  }
}
/* ---------------- Sheets ---------------- */
let sheetReturnFocus = null, settingsReturnFocus = null, settingsWasOpen = false;
function focusDescriptor(el) {
  if (!el || el === document.body) return null;
  return { el, act: el.dataset?.act || "", id: el.dataset?.id || "",
    slot: el.dataset?.slot || "", name: el.dataset?.name || "",
    value: el.dataset?.value || "", tab: el.dataset?.tab || "" };
}
function rememberFocus() {
  const el = document.activeElement;
  if (!el || el.closest?.("#sheet-root,.settings-panel")) return null;
  return focusDescriptor(el);
}
function restoreFocus(desc) {
  if (!desc) return;
  setTimeout(() => {
    let target = desc.el?.isConnected ? desc.el : null;
    if (!target && desc.act) {
      target = [...document.querySelectorAll(`[data-act="${desc.act}"]`)].find(el =>
        (el.dataset.id || "") === desc.id && (el.dataset.slot || "") === desc.slot &&
        (el.dataset.name || "") === desc.name && (el.dataset.value || "") === desc.value &&
        (el.dataset.tab || "") === desc.tab);
    }
    target?.focus?.({ preventScroll: true });
  }, 0);
}
const focusableIn = root => root ? [...root.querySelectorAll(
  'button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),a[href],[tabindex]:not([tabindex="-1"])')]
  .filter(el => el.getClientRects().length) : [];
function openSheet(html) {
  const root = $("#sheet-root");
  if (!root.innerHTML) sheetReturnFocus = rememberFocus();
  document.body.classList.add("sheet-open");
  root.innerHTML = `<div class="sheet-back" data-act="sheet-back">
    <div class="sheet${html.includes("sheet-foot") ? " has-foot" : ""}" role="dialog" aria-modal="true" tabindex="-1"><div class="sheet-scroll">${html}</div></div></div>`;
  const sheet = root.querySelector(".sheet");
  const title = sheet.querySelector("h3");
  if (title) { title.id = "sheet-title"; sheet.setAttribute("aria-labelledby", "sheet-title"); }
  else sheet.setAttribute("aria-label", "Dialog");
  translateUi(root);
  hydratePhotos(root);
  syncHistory();
  const first = focusableIn(sheet)[0];
  (first || sheet).focus({ preventScroll: true });
}
function closeSheet() {
  const wasOpen = !!$("#sheet-root").innerHTML;
  $("#sheet-root").innerHTML = "";
  document.body.classList.remove("sheet-open");
  state.sheetMatch = null;
  state.placeTarget = null;
  if (wasOpen) restoreFocus(sheetReturnFocus);
  sheetReturnFocus = null;
}
function closeSheetFromUser() {
  if (overlayCloseCanGoBack("sheet") && $("#sheet-root").innerHTML) history.back();
  else { closeSheet(); syncHistory(); }
}
function profileSheet(p, actions="", photoIdx=0) {
  if (!p) return;
  const photos = photosOf(p);
  const idx = Math.min(photoIdx, Math.max(photos.length - 1, 0));
  const url = photos[idx];
  const ints = interestsOf(p);
  state.sheetPerson = p; state.sheetActions = actions; state.sheetPhotoIdx = idx;
  openSheet(`
    <button class="profile-hero" data-act="profile-photo" aria-label="Change picture"${url ? ` data-ambient="${esc(photoSrc(url))}"` : ""}>
      ${url ? `<span class="ambient-halo" aria-hidden="true"></span>` : ""}${esc(initials(p.first_name))}${photoImg(url, ' fetchpriority="high"', "hero")}
      ${photos.length > 1 ? `<span class="dots profile-dots">${photos.map((_,i)=>`<i class="${i===idx?"on":""}"></i>`).join("")}</span>` : ""}
    </button>
    <h3>${esc(p.first_name)}, ${esc(p.age)} ${p.verified?'<span class="verified">✓</span>':""}</h3>
    ${p.location ? `<div class="kv"><b>City</b><span data-user-content>${esc(p.location)}</span></div>` : ""}
    ${p.intention ? `<div class="kv"><b>Looking for</b><span>${esc(p.intention)}</span></div>` : ""}
    ${p.studies_work ? `<div class="kv"><b>Studies / work</b><span data-user-content>${esc(p.studies_work)}</span></div>` : ""}
    ${p.headline ? `<p class="profile-headline" data-user-content>${esc(p.headline)}</p>` : ""}
    ${p.bio ? `<div class="kv"><b>About</b><span data-user-content>${esc(p.bio)}</span></div>` : ""}
    ${p.education ? `<div class="kv"><b>Education</b><span>${esc(p.education)}</span></div>` : ""}
    ${(p.languages||[]).length ? `<div class="kv"><b>Languages</b><span>${esc((p.languages||[]).join(", "))}</span></div>` : ""}
    ${p.show_height && p.height_cm ? `<div class="kv"><b>Height</b><span>${esc(p.height_cm)} cm</span></div>` : ""}
    ${p.star_sign ? `<div class="kv"><b>Star sign</b><span>${esc(p.star_sign)}</span></div>` : ""}
    ${(p.prompts||[]).map(item => `<div class="prompt-card"><b>${esc(item.prompt)}</b><p data-user-content>${esc(item.answer)}</p></div>`).join("")}
    ${p.summary_visible && p.summary_text ? `<div class="kv"><b>What I'm looking for</b><span data-user-content>${esc(p.summary_text)}</span></div>` : ""}
    ${ints.length ? `<div class="chips">${ints.map(i=>`<span class="chip on">${esc(i)}</span>`).join("")}</div>` : ""}
    ${actions}
    ${p.id !== state.user?.id ? `<button class="menu-row" data-act="sheet-report" data-id="${esc(p.id)}">Report</button>
    <button class="menu-row danger" data-act="sheet-block" data-id="${esc(p.id)}">Block</button>` : ""}
    <button class="btn ghost" data-act="sheet-close">Close</button>`);
  preloadPhotos(photos, "low", "hero").catch(() => {}); // tap-through ready
}
function filtersSheet() {
  const f = state.filters;
  openSheet(`<div class="sheet-scroll"><h3>Filters</h3>
    <div class="group-label">Age</div>
    <div class="age-row"><input id="flt-min" type="number" min="18" max="99" placeholder="18" value="${f.ageMin || ""}">
      <span>to</span><input id="flt-max" type="number" min="18" max="99" placeholder="Any" value="${f.ageMax || ""}"></div>
    <div class="switch-row"><span>Verified only</span>
      <button class="switch${f.verified?" on":""}" id="flt-verified" aria-label="Verified only" aria-pressed="${f.verified}"><i></i></button></div>
    <div class="group-label">Interests</div>
    ${chipRow("flt_interests", INTERESTS, f.interests, true)}</div>
    <div class="sheet-foot">
      <button class="btn ghost" data-act="filters-clear">Clear all</button>
      <button class="btn primary" data-act="filters-apply">Show people</button>
    </div>`);
  editState.flt_interests = [...f.interests];
  $("#flt-verified").onclick = e => {
    e.currentTarget.classList.toggle("on");
    e.currentTarget.setAttribute("aria-pressed", e.currentTarget.classList.contains("on"));
  };
}
function textSheet(p) {
  if (!p) return;
  state.sheetPerson = p;
  openSheet(`<label class="field"><textarea id="like-text" maxlength="280" placeholder="Write to ${esc(p.first_name)}…"></textarea></label>
    <button class="btn primary" data-act="text-send" data-id="${esc(p.id)}">Send</button>`);
  $("#like-text").focus();
}
function chatMenuSheet() {
  state.sheetMatch = null;
  openSheet(`<h3>${esc(state.chat.person.first_name)}</h3>
    <button class="menu-row danger" data-act="chat-delete">Delete chat</button>
    <button class="menu-row danger" data-act="chat-block">Block</button>
    <button class="menu-row" data-act="chat-report">Report spam</button>
    <button class="btn ghost" data-act="sheet-close">Cancel</button>`);
}
function reportSheet(p) {
  if (!p) return;
  const reasons = [["spam","Spam or scam"],["harassment","Harassment"],["fake_profile","Fake profile"],
    ["inappropriate_photo","Inappropriate photo"],["underage","Underage"],["other","Other"]];
  openSheet(`<h3>Report ${esc(p.first_name)}</h3>
    ${reasons.map(([v,label]) => `<button class="menu-row" data-act="report-reason" data-value="${v}">${label}</button>`).join("")}
    <label class="field">Details (optional)<textarea id="report-details" maxlength="300" placeholder="What happened?"></textarea></label>
    <label class="check-row"><input id="report-block" type="checkbox"> Block ${esc(p.first_name)} too</label>
    <button class="btn ghost" data-act="sheet-close">Cancel</button>`);
  state.sheetPerson = p;
}
function placeSheet(name) {
  if (!PLACES.length) { ensurePlaces().then(() => placeSheet(name)).catch(() => toast("Places could not load.")); return; }
  const p = placeByName(name); if (!p) return;
  ensurePlacePhotos([p]);
  state.sheetPlace = name;
  openSheet(`<div class="sheet-scroll"><div class="place-art place-art-big">${placePhoto(p.name) ? `<img src="${esc(placePhoto(p.name))}" alt="${esc(p.alt || p.name)}">` : ""}<span class="place-art-name">${esc(p.name)}</span></div>
    <h3>${esc(p.name)}</h3>
    <p class="note" style="text-align:left">${esc(p.kind)} · ${esc(p.area)} area · about ${esc(p.distance)} km · ${esc(placeBudgetLabel(p.budget))} · ${esc(placeDurationLabel(p.duration))}</p>
    <p class="place-why">${esc(p.why)}</p>
    <div class="chips">${(p.tags||[]).map(t=>`<span class="tag">${esc(t)}</span>`).join("")}</div></div>
    <div class="sheet-foot place-sheet-foot">
    <button class="btn ghost" data-act="place-save" data-name="${esc(p.name)}">${savedPlaces().includes(p.name) ? "Remove saved" : "Save place"}</button>
    <button class="btn primary" data-act="place-send-open" data-name="${esc(p.name)}">Send to…</button>
    <button class="btn ghost" data-act="sheet-close">Close</button></div>`);
}
function placeSendSheet(name) {
  if (!PLACES.length) { ensurePlaces().then(() => placeSendSheet(name)).catch(() => toast("Places could not load.")); return; }
  const p = placeByName(name); if (!p) return;
  ensurePlacePhotos([p]);
  state.sheetPlace = name; state.placeTarget = null;
  const targets = state.matches.map(m =>
    `<button class="menu-row place-target" aria-pressed="false" data-act="place-target" data-type="match" data-id="${esc(m.matchId)}">
      ${thumb(m.person)}<span style="flex:1;margin-left:11px">${esc(m.person.first_name)}</span></button>`).join("");
  const myGroups = state.groups.filter(g => g.my_status === "joined" && !groupEnded(g));
  const groupTargets = myGroups.map(g =>
    `<button class="menu-row place-target" aria-pressed="false" data-act="place-target" data-type="group" data-id="${esc(g.id)}">
      <span class="group-ic" style="width:44px;height:44px;font-size:17px">${esc(initials(g.name))}</span>
      <span style="flex:1;margin-left:11px">${esc(g.name)}</span></button>`).join("");
  openSheet(`<div class="place-art place-art-big">${placePhoto(p.name) ? `<img src="${esc(placePhoto(p.name))}" alt="">` : ""}<span class="place-art-name">${esc(p.name)}</span></div>
    <h3>Send to…</h3>
    ${targets ? `<div class="group-label">Matches</div>${targets}` : ""}
    ${groupTargets ? `<div class="group-label">My groups</div>${groupTargets}` : ""}
    ${!targets && !groupTargets ? `<p class="note" style="text-align:left">Match or join a group first, then send a place.</p>` : ""}
    <button class="btn primary" id="place-send-confirm" data-act="place-send-confirm" data-name="${esc(p.name)}" disabled>Send</button>
    <button class="btn ghost" data-act="place" data-name="${esc(p.name)}">Back</button>`);
}
const savedPlaces = () => {
  try { const v = JSON.parse(localStorage.getItem("chanceV2SavedPlaces") || "[]");
    if (!Array.isArray(v)) return [];
    const alias = {"Kinoteka":"Kinoteka cinema","BUW Library":"BUW — University Library","Wedel Chocolate Lounge":"E. Wedel chocolate lounge","Catharsis Gaming":"Catharsis Gaming Club"};
    return [...new Set(v.map(x => alias[x] || x))]; } catch { return []; }
};
async function sendPlace(matchId, name) {
  const m = state.matches.find(x => x.matchId === matchId); if (!m) return;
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

function chatMessageMenu(msgId, senderId) {
  const own = senderId === state.user.id;
  openSheet(`<h3>${own ? "Your message" : esc(state.chat.person.first_name)}</h3>
    ${own ? `<button class="menu-row danger" data-act="chat-msg-delete" data-id="${msgId}">Delete for everyone</button>` : ""}
    <button class="menu-row" data-act="chat-msg-hide" data-id="${msgId}">Delete for me</button>
    ${!own ? `<button class="menu-row" data-act="chat-report">Report spam</button>
    <button class="menu-row danger" data-act="chat-block">Block</button>` : ""}
    <button class="btn ghost" data-act="sheet-close">Cancel</button>`);
}
function placeFiltersSheet() {
  editState.p_kinds = [...state.placeKinds];
  editState.p_vibes = [...state.placeVibes];
  editState.p_budget = state.placeBudget === "any" ? null : state.placeBudget;
  editState.p_distance = state.placeDistance === "any" ? null : state.placeDistance;
  editState.p_when = state.placeWhen === "any" ? null : state.placeWhen;
  editState.p_duration = state.placeDuration === "any" ? null : state.placeDuration;
  const single = (name, options, selected) => `<div class="chips">${options.map(([v,label]) =>
    `<button type="button" class="chip${selected===v?" on":""}" data-chip="${name}" data-value="${esc(v)}" data-multi="false" aria-pressed="${selected===v}">${esc(label)}</button>`).join("")}</div>`;
  openSheet(`<div class="sheet-scroll"><h3>Your choices</h3>
    <div class="group-label">What kind of date?</div>${chipRow("p_kinds", PLACE_KINDS, state.placeKinds, true)}
    <div class="group-label">Vibe</div><div class="chips">${PLACE_VIBES.map(([v,label]) =>
      `<button type="button" class="chip${state.placeVibes.includes(v)?" on":""}" data-chip="p_vibes" data-value="${v}" data-multi="true" aria-pressed="${state.placeVibes.includes(v)}">${label}</button>`).join("")}</div>
    <div class="group-label">Budget</div>${single("p_budget",[["any","Any price"],["0","Free"],["1","zł"],["2","złzł"],["3","złzłzł"]],editState.p_budget)}
    <div class="group-label">Distance</div>${single("p_distance",[["any","Any distance"],["2","Within 2 km"],["3","Within 3 km"],["5","Within 5 km"]],editState.p_distance)}
    <div class="group-label">When?</div>${single("p_when",[["any","Any time"],["morning","Morning"],["afternoon","Afternoon"],["evening","Evening"],["weekend","Weekend"]],editState.p_when)}
    <div class="group-label">How long?</div>${single("p_duration",[["any","Any length"],["quick","Quick · under 1 hour"],["medium","1–2 hours"],["long","Half day"]],editState.p_duration)}
    </div>
    <div class="sheet-foot">
      <button class="btn ghost" data-act="place-filters-clear">Clear all</button>
      <button class="btn primary" data-act="place-filters-apply">Show places</button>
    </div>`);
}
function matchPlacePicker() { openPlacePicker("chat-place-send"); }

/* ---------------- First-time hints (Stage 7) ----------------
   Simplified exactly as visualization: light dim, no blur, one small
   soft spotlight, minimum words, Got it dismisses forever per section
   (device + account local). Short demos only: Swipe picture tap,
   Places search, chat + Date place. Overlay never blocks: dim and
   spotlight are pointer-events:none, only the Got it button takes a
   tap. First touch anywhere else stops the demo and fades the dim;
   the small card stays until Got it. Reduced motion: static. */
const HINTS = {
  swipe:    { text: "Tap picture sides. Tap name for profile.", target: "#swipe-photo", demo: "swipe" },
  explore:  { text: "Tap a group to join.", target: ".groups-grid .group-card, [data-act=\"group-new\"]" },
  mine:     { text: "Your groups live here.", target: ".request-card, .groups-grid .group-card, .groups-intro" },
  places:   { text: "Search finds all places.", target: "#place-search", demo: "places" },
  chats:    { text: "Your matches chat here.", target: ".chat-row, .subtabs" },
  likes:    { text: "People who liked you.", target: ".like-card, .subtabs" },
  chat:     { text: "＋ sends a date place.", target: "[data-act=\"chat-plus\"], [data-act=\"group-plus\"]", demo: "chat" },
  settings: { text: "Edit Profile is here.", target: "[data-act=\"open-edit\"]" },
  edit:     { text: "Complete your profile here.", target: ".edit-chapters" },
};
let activeHint = null, hintTimers = [], hintShowTimer = null, hintDemoStopped = false;
const hintReducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
function hintStorageKey() { return state.user ? "chanceV2Hints:" + state.user.id : null; }
function hintSeen() {
  const key = hintStorageKey(); if (!key) return new Set();
  try { const v = JSON.parse(localStorage.getItem(key) || "[]");
    return new Set(Array.isArray(v) ? v.filter(x => HINTS[x]) : []); } catch { return new Set(); }
}
function currentHintSection() {
  if (!state.user || !state.profile || state.crop) return null;
  if (state.settingsPanel) return "settings";
  if (state.view === "edit") return state.editChapter ? null : "edit";
  if (state.view === "chat" || state.view === "group-chat") return voiceRec ? null : "chat";
  if (state.view !== "app") return null;
  if (state.tab === "home")
    return state.deck[state.deckIdx] && !state.deckLoading && !state.deckError ? "swipe" : null;
  if (state.tab === "groups")
    return state.groupsTab === "places" ? "places" : state.groupsTab === "mine" ? "mine" : "explore";
  if (state.tab === "matches") return state.matchesTab === "likes" ? "likes" : "chats";
  return null;
}
function hintTarget(section) { return document.querySelector(HINTS[section].target); }
function scheduleHint() {
  clearTimeout(hintShowTimer);
  const sheetOpen = !!$("#sheet-root")?.innerHTML;
  if (sheetOpen) { $("#hint-root")?.classList.add("hint-hidden"); return; }
  const section = currentHintSection();
  if (activeHint && section === activeHint) { positionHint(); return; }
  if (activeHint) removeHint();
  if (!section || hintSeen().has(section)) return;
  hintShowTimer = setTimeout(showHint, 420);
}
function showHint() {
  const section = currentHintSection();
  if (!section || hintSeen().has(section) || $("#sheet-root")?.innerHTML) return;
  const ae = document.activeElement;
  if (ae && /INPUT|TEXTAREA|SELECT/.test(ae.tagName)) return; // keyboard up: later
  const target = hintTarget(section);
  if (!target) return;
  activeHint = section; hintDemoStopped = false;
  let root = $("#hint-root");
  if (!root) { root = document.createElement("div"); root.id = "hint-root"; document.body.appendChild(root); }
  root.className = "";
  root.innerHTML = `<div class="hint-spot" aria-hidden="true"></div>
    <div class="hint-ghost" aria-hidden="true" hidden></div>
    <div class="hint-chip" aria-hidden="true" hidden>Date place</div>
    <div class="hint-card" role="note">
      <span class="hint-text">${esc(HINTS[section].text)}</span>
      <button class="btn primary small hint-got" data-act="hint-got-it">Got it</button>
    </div>`;
  translateUi(root);
  positionHint();
  document.addEventListener("pointerdown", hintFirstTouch, true);
  window.addEventListener("resize", positionHint);
  window.addEventListener("scroll", positionHint, true);
  if (!hintReducedMotion()) startHintDemo(section, target);
}
function hintSpotRect(section, target) {
  const r = target.getBoundingClientRect();
  if (section === "swipe") { // small soft circle on the picture, not the whole screen
    const d = Math.min(110, r.width * 0.34);
    return { left: r.left + r.width * 0.62 - d / 2, top: r.top + r.height * 0.36 - d / 2,
             width: d, height: d, radius: "50%" };
  }
  const pad = 6, maxH = 230;
  return { left: r.left - pad, top: r.top - pad, width: r.width + pad * 2,
           height: Math.min(r.height + pad * 2, maxH), radius: "24px" };
}
function positionHint() {
  if (!activeHint) return;
  const root = $("#hint-root"), target = hintTarget(activeHint);
  if (!root || !target) return;
  root.classList.remove("hint-hidden");
  const spot = root.querySelector(".hint-spot"), card = root.querySelector(".hint-card");
  const s = hintSpotRect(activeHint, target);
  Object.assign(spot.style, { left: s.left + "px", top: s.top + "px",
    width: s.width + "px", height: s.height + "px", borderRadius: s.radius });
  const vw = window.innerWidth, vh = window.visualViewport?.height || window.innerHeight;
  const cardW = Math.min(320, vw - 32);
  card.style.width = cardW + "px";
  const cardH = card.offsetHeight || 76;
  let left = Math.min(Math.max(16, s.left + s.width / 2 - cardW / 2), vw - cardW - 16);
  let top = s.top + s.height + 14;
  if (top + cardH > vh - 16) top = s.top - cardH - 14;
  top = Math.min(Math.max(16, top), Math.max(16, vh - cardH - 16));
  card.style.left = left + "px"; card.style.top = top + "px";
}
function hintLater(fn, ms) { hintTimers.push(setTimeout(fn, ms)); }
function startHintDemo(section, target) {
  const root = $("#hint-root"); if (!root) return;
  const ghost = root.querySelector(".hint-ghost"), chip = root.querySelector(".hint-chip");
  const r = target.getBoundingClientRect();
  if (section === "swipe") {
    ghost.hidden = false;
    const y = r.top + r.height * 0.36;
    const tap = (x, delay) => hintLater(() => {
      ghost.style.left = x + "px"; ghost.style.top = y + "px";
      ghost.animate?.([{ transform: "translate(-50%,-50%) scale(1.25)", opacity: .35 },
                       { transform: "translate(-50%,-50%) scale(.8)", opacity: .95 },
                       { transform: "translate(-50%,-50%) scale(1.25)", opacity: .35 }],
                      { duration: 620, easing: "ease-in-out" });
    }, delay);
    tap(r.left + r.width * 0.78, 250); tap(r.left + r.width * 0.22, 1150);
    tap(r.left + r.width * 0.78, 2050); tap(r.left + r.width * 0.22, 2950);
    hintLater(stopHintDemo, 3800);
  } else if (section === "places") {
    const input = target;
    if (input.value) return; // user already searching: no fake typing
    const word = "coffee";
    [...word].forEach((_, i) => hintLater(() => { input.value = word.slice(0, i + 1); }, 350 + i * 170));
    hintLater(() => { if (input.value === word) input.value = ""; }, 350 + word.length * 170 + 1100);
    hintLater(stopHintDemo, 350 + word.length * 170 + 1250);
  } else if (section === "chat") {
    ghost.hidden = false;
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const once = delay => {
      hintLater(() => { ghost.style.left = x + "px"; ghost.style.top = y + "px";
        ghost.animate?.([{ transform: "translate(-50%,-50%) scale(1.25)", opacity: .35 },
                         { transform: "translate(-50%,-50%) scale(.8)", opacity: .95 },
                         { transform: "translate(-50%,-50%) scale(1.25)", opacity: .35 }],
                        { duration: 620, easing: "ease-in-out" }); }, delay);
      hintLater(() => { chip.hidden = false;
        chip.style.left = Math.max(16, r.left - 6) + "px";
        chip.style.top = (r.top - 52) + "px"; }, delay + 650);
      hintLater(() => { chip.hidden = true; }, delay + 1750);
    };
    once(250); once(2300);
    hintLater(stopHintDemo, 4300);
  }
}
function stopHintDemo() {
  if (!activeHint || hintDemoStopped) return;
  hintDemoStopped = true;
  hintTimers.forEach(clearTimeout); hintTimers = [];
  const root = $("#hint-root"); if (!root) return;
  root.classList.add("hint-demo-stopped"); // dim fades, small card stays
  const ghost = root.querySelector(".hint-ghost"), chip = root.querySelector(".hint-chip");
  if (ghost) ghost.hidden = true;
  if (chip) chip.hidden = true;
  if (activeHint === "places") { const input = $("#place-search");
    if (input && input.value === "coffee" && !state.placeQuery) input.value = ""; }
}
function hintFirstTouch(e) {
  if (e.target.closest?.(".hint-card")) return; // Got it handles itself
  stopHintDemo();
}
function removeHint() {
  clearTimeout(hintShowTimer);
  hintTimers.forEach(clearTimeout); hintTimers = [];
  document.removeEventListener("pointerdown", hintFirstTouch, true);
  window.removeEventListener("resize", positionHint);
  window.removeEventListener("scroll", positionHint, true);
  if (activeHint === "places") { const input = $("#place-search");
    if (input && input.value === "coffee" && !state.placeQuery) input.value = ""; }
  activeHint = null; hintDemoStopped = false;
  $("#hint-root")?.remove();
}
function dismissHint() { // Got it: forever for this section, device + account
  if (activeHint) {
    const seen = hintSeen(); seen.add(activeHint);
    const key = hintStorageKey();
    if (key) try { localStorage.setItem(key, JSON.stringify([...seen])); } catch {}
  }
  removeHint();
}
function replayHints() {
  const key = hintStorageKey();
  if (key) try { localStorage.removeItem(key); } catch {}
  removeHint();
  state.settingsPanel = false; state.settingsSection = null;
  state.view = "app"; state.tab = "home"; render(); loadDeck();
  toast("Hints will show again.");
}


/* ---------------- Stage 8: ambient blend + book swipe ----------------
   Ambient: sample the picture's edge colours on a tiny canvas and paint a
   small soft halo BEHIND the picture (Swipe / Likes / profile gallery).
   The picture itself is never tinted or filtered; the halo fades into the
   theme background with no hard edge. CORS-safe: crossOrigin anonymous,
   any failure (tainted canvas, load error) keeps the peach fallback.
   Results cached per URL so re-renders and picture changes are cheap. */
const ambientCache = new Map(); // url -> [tl,tr,bl,br] | null (failed)
function ambientEdgeColors(img) {
  const W = 24, H = 24;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, W, H);
  const data = ctx.getImageData(0, 0, W, H).data; // throws if tainted
  const avg = (x0, x1, y0, y1) => {
    let r = 0, g = 0, b = 0, n = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = (y * W + x) * 4;
      if (data[i + 3] < 24) continue;
      r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
    }
    if (!n) return null;
    return `rgb(${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)})`;
  };
  // Edge bands only: left/right columns + top/bottom rows per corner.
  const tl = avg(0, 5, 0, 6), tr = avg(W - 5, W, 0, 6);
  const bl = avg(0, 5, H - 6, H), br = avg(W - 5, W, H - 6, H);
  canvas.width = 0;
  return (tl && tr && bl && br) ? [tl, tr, bl, br] : null;
}
function sampleAmbient(url) {
  if (ambientCache.has(url)) return Promise.resolve(ambientCache.get(url));
  const promise = new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => {
      let colors = null;
      try { colors = ambientEdgeColors(img); } catch { colors = null; }
      resolve(colors);
    };
    img.onerror = () => resolve(null);
    img.src = url;
  }).then(colors => {
    if (ambientCache.size > 80) ambientCache.delete(ambientCache.keys().next().value);
    ambientCache.set(url, colors);
    return colors;
  });
  ambientCache.set(url, promise);
  return promise;
}
function applyAmbient(root) {
  if (!root) return;
  root.querySelectorAll("[data-ambient]").forEach(el => {
    const url = el.dataset.ambient;
    if (!url) return;
    const paint = colors => {
      if (!colors || !el.isConnected || el.dataset.ambient !== url) return;
      el.style.setProperty("--amb-tl", colors[0]);
      el.style.setProperty("--amb-tr", colors[1]);
      el.style.setProperty("--amb-bl", colors[2]);
      el.style.setProperty("--amb-br", colors[3]);
      el.classList.add("ambient-on");
    };
    const cached = ambientCache.get(url);
    if (Array.isArray(cached)) paint(cached);
    else if (cached === null) return; // known failure: peach fallback stays
    else sampleAmbient(url).then(paint).catch(() => {});
  });
}

/* Book swipe: horizontal swipe anywhere moves between the six pages
   Swipe -> Explore -> My groups -> Places -> Chats -> Likes (and back).
   Current page follows the finger (translate + slight scale/blur/fade,
   like a page receding), the new page sharpens in over it. Vertical
   scroll is untouched; inputs, sliders, search, chat, sheets and the
   horizontal date panel keep their own gestures. Tap picture centre
   rule is preserved: a drag past the threshold suppresses the click. */
const BOOK_PAGES = [
  { tab: "home" },
  { tab: "groups", groupsTab: "explore" },
  { tab: "groups", groupsTab: "mine" },
  { tab: "groups", groupsTab: "places" },
  { tab: "matches", matchesTab: "chats" },
  { tab: "matches", matchesTab: "likes" },
];
function bookPageIndex() {
  if (state.tab === "home") return 0;
  if (state.tab === "groups")
    return state.groupsTab === "places" ? 3 : state.groupsTab === "mine" ? 2 : 1;
  return state.matchesTab === "likes" ? 5 : 4;
}
const bookReducedMotion = () =>
  window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
function goToBookPage(index, dir) {
  const page = BOOK_PAGES[index];
  if (!page) return;
  state.view = "app"; state.tab = page.tab;
  if (page.groupsTab) state.groupsTab = page.groupsTab;
  if (page.matchesTab) state.matchesTab = page.matchesTab;
  state.bookEnter = dir;
  render();
  if (page.tab === "home") loadDeck();
  else if (page.tab === "groups") { if (page.groupsTab !== "places") loadGroups(); }
  else { loadMatches(); loadLikes(); }
}
const BOOK_EXCLUDE = "input,textarea,select,[contenteditable],.date-panel,.sheet-back," +
  ".settings-panel-back,.crop-wrap,.chat-msgs,.composer,.bottombar,.subtabs,[data-no-book]";
let bookDrag = null;
function bookPageEl() { return document.querySelector("#app main"); }
function bookResetPage(animate) {
  const page = bookPageEl();
  if (page) {
    page.style.transition = animate ? "transform .24s cubic-bezier(.22,.8,.28,1),opacity .24s ease,filter .24s ease" : "";
    page.style.transform = ""; page.style.opacity = ""; page.style.filter = "";
    if (animate) setTimeout(() => { if (page.isConnected) page.style.transition = ""; }, 260);
  }
  const bar = document.querySelector(".bottombar");
  if (bar) bar.style.setProperty("--active-index",
    ["home", "groups", "matches"].indexOf(state.tab));
}
document.addEventListener("pointerdown", e => {
  if (state.view !== "app" || state.settingsPanel) return;
  if (!e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
  if ($("#sheet-root").innerHTML) return;
  if (e.target.closest(BOOK_EXCLUDE)) return;
  if (e.clientX > window.innerWidth - 16) return; // scrollbar
  bookDrag = { id: e.pointerId, x: e.clientX, y: e.clientY,
    t: performance.now(), dx: 0, dy: 0, locked: false, index: bookPageIndex() };
}, { passive: true });
document.addEventListener("pointermove", e => {
  if (!bookDrag || e.pointerId !== bookDrag.id) return;
  bookDrag.dx = e.clientX - bookDrag.x;
  bookDrag.dy = e.clientY - bookDrag.y;
  const { dx, dy } = bookDrag;
  if (!bookDrag.locked) {
    if (Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx)) { bookDrag = null; return; } // vertical scroll wins
    if (Math.abs(dx) < 14 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    bookDrag.locked = true;
  }
  if (e.cancelable) e.preventDefault();
  if (bookReducedMotion()) return; // instant: commit on release, no follow/blur
  const dir = dx < 0 ? 1 : -1;
  const target = bookDrag.index + dir;
  const atEdge = target < 0 || target >= BOOK_PAGES.length;
  const shown = atEdge ? dx * 0.28 : dx * 0.92; // edge resistance
  const page = bookPageEl();
  if (page) {
    const progress = Math.min(Math.abs(dx) / window.innerWidth, 1);
    page.style.transition = "none";
    page.style.transformOrigin = dir > 0 ? "left center" : "right center";
    page.style.transform =
      `translateX(${shown}px) scale(${1 - progress * 0.045}) rotateY(${dir * progress * -7}deg)`;
    page.style.opacity = String(1 - progress * 0.22);
    page.style.filter = `blur(${Math.min(Math.abs(dx) / 90, 3)}px)`;
  }
  // Bottom bar indicator follows toward the target tab; top subtabs and
  // bottom bar fully sync on commit via render().
  const bar = document.querySelector(".bottombar");
  if (bar && !atEdge) {
    const from = ["home", "groups", "matches"].indexOf(state.tab);
    const to = ["home", "groups", "matches"].indexOf(BOOK_PAGES[target].tab);
    const progress = Math.min(Math.abs(dx) / 170, 1);
    bar.style.setProperty("--active-index", from + (to - from) * progress);
  }
}, { passive: false });
function bookDragEnd(e, cancelled) {
  if (!bookDrag || e.pointerId !== bookDrag.id) return;
  const drag = bookDrag; bookDrag = null;
  if (!drag.locked) return;
  const dt = Math.max(performance.now() - drag.t, 1);
  const velocity = Math.abs(drag.dx) / dt;
  const dir = drag.dx < 0 ? 1 : -1;
  const target = drag.index + dir;
  const commit = !cancelled && target >= 0 && target < BOOK_PAGES.length &&
    (Math.abs(drag.dx) >= 64 || (Math.abs(drag.dx) >= 32 && velocity > 0.45));
  state.bookSuppressUntil = Date.now() + 400; // drag must not become a tap
  if (commit) goToBookPage(target, dir);
  else bookResetPage(!bookReducedMotion());
}
document.addEventListener("pointerup", e => bookDragEnd(e, false), { passive: true });
document.addEventListener("pointercancel", e => bookDragEnd(e, true), { passive: true });

/* ---------------- history (LOG-34) ----------------
   One entry per view/tab/chat/sheet/panel signature. Auth and load-error
   views replace instead of pushing, so Back never returns to login.
   Closing a sheet/panel replaces its entry; Back from an open sheet or
   panel pops that entry and closes it. */
function historySignature() {
  return {
    view: state.view, tab: state.tab, groupsTab: state.groupsTab,
    matchesTab: state.matchesTab,
    chatId: state.view === "chat" ? state.chat?.matchId || null : null,
    groupId: state.view === "group-chat" ? state.groupChat?.id || null : null,
    editChapter: state.view === "edit" ? state.editChapter : null,
    panel: !!state.settingsPanel,
    sheet: !!$("#sheet-root")?.innerHTML,
  };
}
const HISTORY_REPLACE_VIEWS = ["boot","welcome","login","signup","forgot",
  "check-email","recovery","register","load-error","restricted"];
function syncHistory() {
  if (restoringHistory) return;
  const sig = historySignature();
  if (lastHistorySig && JSON.stringify(sig) === JSON.stringify(lastHistorySig)) return;
  const onlyOverlayClosed = lastHistorySig &&
    ["view","tab","groupsTab","matchesTab","chatId","groupId","editChapter"]
      .every(k => sig[k] === lastHistorySig[k]) &&
    sig.panel <= lastHistorySig.panel && sig.sheet <= lastHistorySig.sheet;
  const replace = !lastHistorySig || onlyOverlayClosed ||
    HISTORY_REPLACE_VIEWS.includes(sig.view) ||
    HISTORY_REPLACE_VIEWS.includes(lastHistorySig.view);
  if (!lastHistorySig && history.state?.chance)
    historyDepth = history.state.depth || 0;
  if (!replace) historyDepth++;
  history[replace ? "replaceState" : "pushState"](
    { chance: true, depth: historyDepth, sig }, "",
    location.pathname + location.search + location.hash);
  historyStack.length = historyDepth;
  historyStack[historyDepth] = sig;
  lastHistorySig = sig;
}
function goBackInApp(fallback) {
  if (historyDepth > 0 && history.state?.chance) { history.back(); return true; }
  fallback(); return false;
}
const HISTORY_BASE_KEYS = ["view","tab","groupsTab","matchesTab","chatId","groupId","editChapter"];
/* Closing an overlay may use history.back() ONLY when the previous entry
   is the same screen without that overlay. After Edit/Account/Admin ->
   back to the Settings panel, the previous entry is that subpage, so
   history.back() from the panel X reopened the subpage (exit loop).
   In that case close in place; syncHistory replaces the panel entry. */
function overlayCloseCanGoBack(kind) {
  const prev = historyStack[historyDepth - 1];
  return historyDepth > 0 && history.state?.chance && !!lastHistorySig?.[kind] &&
    !!prev && !prev[kind] &&
    HISTORY_BASE_KEYS.every(k => prev[k] === lastHistorySig[k]) &&
    (kind === "panel" ? prev.sheet === lastHistorySig.sheet
                      : prev.panel === lastHistorySig.panel);
}
function closeSettingsPanel() {
  captureFeedback();
  if (overlayCloseCanGoBack("panel")) history.back();
  else { state.settingsPanel = false; state.settingsSection = null; render(); }
}
/* "← Settings" from Edit/Account/Admin: Back only if it lands on the
   panel entry; otherwise (chapter entries, deep entry) go there directly
   so the label always tells the truth. */
function backToSettingsPanel() {
  const prev = historyStack[historyDepth - 1];
  if (historyDepth > 0 && history.state?.chance && prev?.panel) history.back();
  else { state.view = "app"; state.settingsPanel = true; state.settingsSection = null; render(); }
}
window.addEventListener("popstate", e => {
  const sig = e.state?.sig;
  if (!e.state?.chance || !sig) return;
  if (!HISTORY_REPLACE_VIEWS.includes(sig.view) &&
      (!state.user || accountRestricted() ||
       (state.profile && !profileComplete(state.profile)))) {
    // Logged out / incomplete: never restore an app shell from history.
    closeSheet(); state.settingsPanel = false; state.settingsSection = null;
    if (accountRestricted()) state.view = "restricted";
    else if (state.user && state.profile) startRegistration();
    else state.view = "welcome";
    lastHistorySig = null; historyDepth = e.state.depth || 0;
    historyStack[historyDepth] = sig;
    render(); return;
  }
  restoringHistory = true;
  historyDepth = e.state.depth || 0;
  lastHistorySig = sig;
  historyStack[historyDepth] = sig;
  if (!sig.sheet && $("#sheet-root").innerHTML) closeSheet();
  state.settingsPanel = !!sig.panel;
  if (!sig.panel) state.settingsSection = null;
  if (sig.view !== "chat" && state.channel && sb) {
    sb.removeChannel(state.channel); state.channel = null;
  }
  if (sig.view !== "group-chat" && state.groupChannel && sb) {
    sb.removeChannel(state.groupChannel); state.groupChannel = null;
  }
  if (sig.view !== "chat" && sig.view !== "group-chat") cleanupVoice();
  if (sig.view !== "edit" && state.view === "edit") {
    cleanupVerification();
    if (state.crop?.url?.startsWith("blob:")) URL.revokeObjectURL(state.crop.url);
    state.crop = null;
  }
  state.view = sig.view; state.tab = sig.tab;
  state.groupsTab = sig.groupsTab; state.matchesTab = sig.matchesTab;
  state.editChapter = sig.editChapter;
  restoringHistory = false;
  if (sig.view === "chat" && sig.chatId) {
    if (state.chat?.matchId === sig.chatId) { render(); return; }
    const m = state.matches.find(x => x.matchId === sig.chatId);
    if (m) { openChat(m); return; }
    loadMatches().then(() => {
      const fresh = state.matches.find(x => x.matchId === sig.chatId);
      if (fresh) openChat(fresh);
      else { state.view = "app"; state.tab = "matches"; render(); }
    });
    render(); return;
  }
  if (sig.view === "group-chat" && sig.groupId) {
    if (state.groupChat?.id === sig.groupId) { render(); return; }
    const g = state.groups.find(x => x.id === sig.groupId && x.my_status === "joined");
    if (g) { openGroupChat(g); return; }
    loadGroups().then(() => {
      const fresh = state.groups.find(x => x.id === sig.groupId && x.my_status === "joined");
      if (fresh) openGroupChat(fresh);
      else { state.view = "app"; state.tab = "groups"; render(); }
    });
    render(); return;
  }
  render();
  if (sig.view === "app" && sig.tab === "groups") loadGroups();
  if (sig.view === "app" && sig.tab === "matches") { loadMatches(); loadLikes(); }
  if (sig.view === "admin") loadModerationQueue();
  if (sig.view === "edit" && !state.myPhotosLoaded) loadMyPhotos();
});

/* ---------------- render + events ---------------- */
function render() {
  const panelOpening = state.settingsPanel && !settingsWasOpen;
  if (panelOpening) settingsReturnFocus = rememberFocus();
  const panelFocusDesc = settingsWasOpen && state.settingsPanel &&
    document.activeElement?.closest?.(".settings-panel")
    ? focusDescriptor(document.activeElement) : null;
  document.body.classList.toggle("chat-open", state.view === "chat" || state.view === "group-chat");
  if (state.view === "chat" || state.view === "group-chat") setViewportHeight();
  const draftEl = $("#chat-input");
  const draft = draftEl ? draftEl.value : null;
  const hadFocus = draftEl && document.activeElement === draftEl;
  const selStart = draftEl?.selectionStart, selEnd = draftEl?.selectionEnd;
  const oldMsgs = $("#chat-msgs");
  const chatScroll = oldMsgs ? {
    top: oldMsgs.scrollTop,
    nearBottom: oldMsgs.scrollHeight - oldMsgs.scrollTop - oldMsgs.clientHeight < 90,
  } : null;
  const panelScroll = settingsWasOpen && state.settingsPanel
    ? $(".settings-panel")?.scrollTop : null;
  const app = $("#app");
  const views = {
    welcome: viewWelcome, login: viewLogin, signup: viewSignup, forgot: viewForgot,
    "check-email": viewCheckEmail, recovery: viewRecovery, register: viewRegister,
    app: viewApp, chat: viewChat, "group-chat": viewGroupChat, "load-error": viewLoadError,
    settings: viewSettings, edit: viewEdit, admin: viewAdmin, restricted: viewRestricted,
  };
  app.innerHTML = (views[state.view] || viewWelcome)() + settingsPanelHtml();
  if (window.scrollX) window.scrollTo(0, window.scrollY); // never stay panned left (iOS zoom)
  document.body.classList.toggle("sheet-open", state.settingsPanel || !!$("#sheet-root").innerHTML);
  translateUi(app);
  hydratePhotos(app);
  if (state.bookEnter) {
    const page = app.querySelector("main");
    if (page && !bookReducedMotion()) page.classList.add(state.bookEnter > 0 ? "book-enter-next" : "book-enter-prev");
    state.bookEnter = 0;
  }
  bindCrop();
  const pwNew = $("#pw-new");
  if (pwNew) { pwNew.addEventListener("input", updatePwStrength); updatePwStrength(); }
  if (state.view === "register") {
    app.querySelectorAll("input").forEach(input =>
      input.addEventListener("input", updateRegNext));
    updateRegNext();
  }
  const composer = $("#composer") || $("#group-composer");
  if (composer) {
    const isGroup = composer.id === "group-composer";
    composer.onsubmit = e => { e.preventDefault(); isGroup ? sendGroupMessage() : sendMessage(); };
    const input = $("#chat-input");
    if (draft) input.value = draft;
    const grow = () => { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 120) + "px"; };
    input.addEventListener("input", grow); grow();
    const settle = () => { setViewportHeight(); scrollChat(); };
    input.addEventListener("focus", () => { setTimeout(settle, 60); setTimeout(settle, 320); });
    input.addEventListener("blur", () => { setTimeout(setViewportHeight, 60); setTimeout(setViewportHeight, 320); });
    if (hadFocus) {
      input.focus();
      try { input.setSelectionRange(selStart, selEnd); } catch {}
    }
  }
  const newMsgs = $("#chat-msgs");
  if (newMsgs) newMsgs.onscroll = () => {
    if (newMsgs.scrollTop < 80)
      state.view === "group-chat" ? loadOlderGroup() : loadOlderChat();
  };
  if (newMsgs && chatScroll) {
    newMsgs.scrollTop = chatScroll.nearBottom ? newMsgs.scrollHeight : chatScroll.top;
  }
  document.querySelectorAll(".chat-msgs .bubble[data-msg-id]").forEach(b => {
    let timer = null, startX = 0, startY = 0;
    b.addEventListener("pointerdown", e => {
      startX = e.clientX; startY = e.clientY;
      timer = setTimeout(() => {
        state.suppressClickUntil = Date.now() + 800;
        state.view === "group-chat"
          ? groupMessageMenu(b.dataset.msgId, b.dataset.sender)
          : chatMessageMenu(b.dataset.msgId, b.dataset.sender);
      }, 550);
    });
    b.addEventListener("pointermove", e => {
      if (Math.hypot(e.clientX - startX, e.clientY - startY) > 10) clearTimeout(timer);
    });
    ["pointerup","pointerleave","pointercancel"].forEach(ev =>
      b.addEventListener(ev, () => clearTimeout(timer)));
    b.addEventListener("contextmenu", e => e.preventDefault());
  });
  const bindSearch = (id, setValue) => {
    const input = document.getElementById(id); if (!input) return;
    const handler = e => {
      if (e.isComposing) return;
      setValue(input.value);
      const pos = input.selectionStart, scrollY = window.scrollY;
      render();
      const next = document.getElementById(id);
      if (next) { next.focus(); try { next.setSelectionRange(pos, pos); } catch {} }
      window.scrollTo(0, scrollY);
    };
    input.oninput = handler;
    input.oncompositionend = handler;
  };
  const vc = $("#verify-consent"); if (vc) vc.onchange = () => { state.verification.consent = vc.checked; render(); };
  bindSearch("group-search", v => { state.groupQuery = v; });
  bindSearch("place-search", v => { state.placeQuery = v; });
  const panelEl = $(".settings-panel");
  if (panelEl && panelScroll) panelEl.scrollTop = panelScroll;
  if (panelEl && panelOpening)
    (panelEl.querySelector('[data-act="settings-close"]') || focusableIn(panelEl)[0])
      ?.focus({ preventScroll: true });
  else if (panelEl && panelFocusDesc) restoreFocus(panelFocusDesc);
  else if (!panelEl && settingsWasOpen) restoreFocus(settingsReturnFocus);
  settingsWasOpen = !!panelEl;
  syncHistory();
  scheduleHint();
}
/* Errors set via textContent after render: translate those nodes only. */
new MutationObserver(muts => {
  muts.forEach(m => {
    const el = m.target.nodeType === 1 ? m.target : m.target.parentElement;
    const box = el?.closest?.(".error,#f-ok,.voice-error");
    if (box && box.textContent) { const out = tr(box.textContent.trim()); if (out !== box.textContent.trim()) box.textContent = out; }
  });
}).observe(document.body, { childList: true, characterData: true, subtree: true });
document.addEventListener("click", async e => {
  if (Date.now() < (state.bookSuppressUntil || 0)) {
    state.bookSuppressUntil = 0;
    e.preventDefault(); e.stopPropagation(); return;
  }
  if (Date.now() < photoDragSuppressUntil && e.target.closest(".photo-slot")) {
    e.preventDefault(); e.stopPropagation(); return;
  }
  if (Date.now() < state.suppressClickUntil && e.target.closest(".bubble[data-msg-id]")) {
    state.suppressClickUntil = 0;
    e.preventDefault(); return;
  }
  const chip = e.target.closest("[data-chip]");
  if (chip) {
    const name = chip.dataset.chip, value = chip.dataset.value, multi = chip.dataset.multi === "true";
    const store = /^(e_|flt_|g_|p_)/.test(name) ? editState : state.reg;
    if (multi) {
      const arr = store[name] || (store[name] = []);
      const i = arr.indexOf(value);
      if (i >= 0) arr.splice(i, 1); else arr.push(value);
      chip.classList.toggle("on");
      chip.setAttribute("aria-pressed", chip.classList.contains("on"));
    } else {
      const deselect = /^p_/.test(name) && store[name] === value;
      store[name] = deselect ? null : value;
      chip.parentNode.querySelectorAll(".chip").forEach(c => {
        const on = !deselect && c === chip;
        c.classList.toggle("on", on);
        c.setAttribute("aria-pressed", on);
      });
    }
    if (state.view === "register") updateRegNext();
    if (/^g_/.test(name)) updateCreateGroupBtn();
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
    "recovery-cancel": async () => { await sb.auth.signOut(); },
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
    "tab": () => { state.tab = el.dataset.tab; state.view = "app";
      if (state.tab === "groups") state.notifyDots.groups = false;
      if (state.tab === "matches") { if (state.matchesTab === "likes") state.notifyDots.likes = false; else state.notifyDots.matches = false; }
      render();
      if (state.tab === "home") loadDeck();
      if (state.tab === "matches") { loadMatches(); loadLikes(); }
      if (state.tab === "groups") loadGroups(); },
    "groups-tab": () => { state.groupsTab = el.dataset.tab; if (state.groupsTab === "mine") state.notifyDots.groups = false; render();
      if (state.groupsTab !== "places") loadGroups(); },
    "group-date": () => { state.groupDate = el.dataset.value; render(); },
    "groups-retry": () => loadGroups(),
    "places-retry": () => { placesLoadError = false; placePhotoFailed.clear(); render(); },
    "group-open": () => openGroup(el.dataset.id),
    "group-join": () => joinGroup(el.dataset.id),
    "group-menu": () => { const g = state.groups.find(x => x.id === el.dataset.id); if (g) groupMenuSheet(g); },
    "group-new": () => newGroupSheet(),
    "group-create": () => createGroup(el),
    "request-approve": () => decideRequest(el.dataset.groupId, el.dataset.userId, true),
    "request-decline": () => decideRequest(el.dataset.groupId, el.dataset.userId, false),
    "group-clear-search": () => { state.groupQuery = ""; render(); },
    "capacity-minus": () => { editState.g_capacity = Math.max(2, (editState.g_capacity || 6) - 1);
      $("#g-capacity-value").textContent = editState.g_capacity; updateCreateGroupBtn(); },
    "capacity-plus": () => { editState.g_capacity = Math.min(100, (editState.g_capacity || 6) + 1);
      $("#g-capacity-value").textContent = editState.g_capacity; updateCreateGroupBtn(); },
    "group-cancel-request": async () => {
      const { data, error } = await sb.rpc("cancel_group_request",{p_group_id:el.dataset.id});
      if (error || !data) return toast("Request could not be cancelled.");
      closeSheet(); await loadGroups(); render(); toast("Request cancelled");
    },
    "group-unhide": () => {
      const hidden = hiddenGroups(); hidden.delete(el.dataset.id);
      localStorage.setItem("chanceV2HiddenGroups", JSON.stringify([...hidden]));
      closeSheet(); render(); toast("Group shown again");
    },
    "group-remove-member": async () => {
      const { data, error } = await sb.rpc("remove_group_member",{p_group_id:state.groupChat.id,p_user_id:el.dataset.id});
      if (error || !data) return toast("Member could not be removed.");
      state.groupMembers = state.groupMembers.filter(m => m.user_id !== el.dataset.id);
      groupInfoSheet(); toast("Member removed");
    },
    "group-chat-back": () => goBackInApp(() => { cleanupVoice(); if (state.groupChannel && sb) { sb.removeChannel(state.groupChannel); state.groupChannel=null; } state.view = "app"; state.tab = "groups"; render(); loadGroups(); }),
    "group-info": () => groupInfoSheet(),
    "group-member": () => { const m = state.groupMembers.find(x => x.user_id === el.dataset.id); if (m) profileSheet(m.person); },
    "group-chat-menu": () => groupMenuSheet(state.groupChat, true),
    "group-plus": () => groupPlacePicker(),
    "group-place-send": () => sendPlaceToGroup(state.groupChat.id, el.dataset.name),
    "place-send-open": () => placeSendSheet(el.dataset.name),
    "place-target": () => {
      state.placeTarget = { type: el.dataset.type, id: el.dataset.id };
      document.querySelectorAll(".place-target").forEach(row => {
        row.classList.toggle("selected", row === el);
        row.setAttribute("aria-pressed", row === el);
      });
      const btn = $("#place-send-confirm"); if (btn) btn.disabled = false;
    },
    "place-send-confirm": () => {
      if (!state.placeTarget) return;
      return state.placeTarget.type === "group"
        ? sendPlaceToGroup(state.placeTarget.id, el.dataset.name)
        : sendPlace(state.placeTarget.id, el.dataset.name);
    },
    "place-saved-toggle": () => { state.placeSavedOnly = !state.placeSavedOnly; render(); },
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
      const { data, error } = await sb.rpc("leave_group",{p_group_id:el.dataset.id});
      if (error || !data) return toast("Could not leave group.");
      if (state.groupChannel && sb) { sb.removeChannel(state.groupChannel); state.groupChannel=null; }
      closeSheet(); state.view = "app"; state.tab = "groups"; state.groupsTab = "mine";
      await loadGroups(); render(); toast("Left group");
    },
    "group-delete": () => openSheet(`<h3>Delete group?</h3>
      <p>Group, members and messages are deleted for everyone.</p>
      <button class="btn danger" data-act="group-delete-confirm" data-id="${el.dataset.id}">Delete group</button>
      <button class="btn ghost" data-act="sheet-close">Cancel</button>`),
    "group-delete-confirm": async () => {
      const { data, error } = await sb.from("groups").delete().eq("id", el.dataset.id).select("id");
      if (error || !data?.length) return toast("Only the group owner can delete this group.");
      if (state.groupChannel && sb) { sb.removeChannel(state.groupChannel); state.groupChannel=null; }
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
      const msg = state.groupMessages.find(m => m.id === el.dataset.id);
      const { error } = await sb.from("group_messages").delete().eq("id", el.dataset.id);
      if (error) return toast(error.message);
      if (msg?.audio_path) { signedVoiceUrls.delete(msg.audio_path);
        sb.storage.from("voice-messages").remove([msg.audio_path]).catch(() => {}); }
      state.groupMessages = state.groupMessages.filter(m => m.id !== el.dataset.id);
      closeSheet(); render();
    },
    "group-msg-hide": () => {
      const hidden = safeJsonSet("chanceV2HiddenGroupMsgs");
      hidden.add(el.dataset.id);
      localStorage.setItem("chanceV2HiddenGroupMsgs", JSON.stringify([...hidden]));
      state.groupMessages = state.groupMessages.filter(m => m.id !== el.dataset.id);
      closeSheet(); render();
    },
    "group-msg-block": () => blockPerson(
      state.sheetPerson || { id: el.dataset.id, first_name: groupMemberName(el.dataset.id) },
      () => render()),
    "group-msg-report": async () => {
      const { error } = await sb.from("group_reports").insert({
        reporter_id: state.user.id, group_id: state.groupChat.id,
        reported_user_id: el.dataset.id, reason: "spam" });
      if (error) return toast(error.message || "Report not sent.");
      closeSheet(); toast("Report sent. Thank you.");
    },
    "matches-tab": () => { state.matchesTab = el.dataset.tab; if (state.matchesTab === "likes") state.notifyDots.likes = false; else state.notifyDots.matches = false; render(); loadLikes(); },
    "open-settings": () => { state.settingsPanel = true; render(); },
    "settings-close": () => closeSettingsPanel(),
    "settings-panel-back": () => { if (e.target === el) closeSettingsPanel(); },
    "settings-section": () => { captureFeedback();
      state.settingsSection = state.settingsSection === el.dataset.value ? null : el.dataset.value; render(); },
    "notify-toggle": () => { const prefs = notifyPrefs(); prefs[el.dataset.value] = !prefs[el.dataset.value];
      localStorage.setItem("chanceV2Notify", JSON.stringify(prefs)); syncPushPrefs(); render(); },
    "notify-enable": () => enableNotifications(),
    "notify-disable": () => disableNotifications(),
    "notify-open": () => openNotifyTarget(el.dataset.target, el.dataset.id),
    "notify-close": () => { el.closest(".notify-toast")?.remove(); },
    "feedback-cat": () => { captureFeedback();
      // v36: select in place, never render(). A full render recreated the
      // Settings panel (scroll reset to top + slide-in replay), so the tap
      // looked lost and the chosen chip jumped off-screen. Explicit choice
      // only: nothing is preselected, tap sets exactly one category.
      state.feedbackDraft.category = el.dataset.value;
      document.querySelectorAll('[data-act="feedback-cat"]').forEach(c => {
        const on = c.dataset.value === el.dataset.value;
        c.classList.toggle("on", on);
        c.setAttribute("aria-pressed", on);
      });
      const err = $("#fb-error"); if (err) err.textContent = "";
    },
    "feedback-again": () => { state.feedbackSent = false; render(); },
    "feedback-send": async () => {
      captureFeedback();
      const fb = state.feedbackDraft;
      // State is authoritative; the visible .on chip is the fallback so
      // what the user sees selected is exactly what gets sent.
      if (!fb.category)
        fb.category = document.querySelector('[data-act="feedback-cat"].on')?.dataset.value || "";
      if (!["bug","idea","account","other"].includes(fb.category)) {
        fb.category = "";
        $("#fb-error").textContent = "Choose a category."; return;
      }
      $("#fb-error").textContent = "";
      if (!fb.message.trim()) { $("#fb-error").textContent = "Write your feedback."; return; }
      const { error } = await sb.from("feedback").insert({
        user_id: state.user.id, category: fb.category, message: fb.message.trim(),
        contact: fb.contact.trim() || null,
        language: window.ChanceI18n ? window.ChanceI18n.lang : "en", app_version: "v45" });
      if (error) { $("#fb-error").textContent = /feedback|relation|schema cache|does not exist/i.test(error.message || "")
        ? "Feedback is finishing setup. Try again later." : (error.message || "Feedback not sent."); return; }
      state.feedbackDraft = { category: "", message: "", contact: "" };
      state.feedbackSent = true; render(); toast("Feedback sent. Thank you.");
    },
    "account-open": () => { captureFeedback(); state.settingsPanel = false; state.settingsSection = null;
      state.view = "settings"; render(); },
    "admin-open": () => { captureFeedback(); state.settingsPanel = false;
      state.settingsSection = null; state.view = "admin"; render(); loadModerationQueue(); },
    "admin-back": () => backToSettingsPanel(),
    "admin-tab": () => { state.adminTab = el.dataset.value; render(); loadModerationQueue(); },
    "admin-refresh": () => loadModerationQueue(),
    "admin-feedback-status": async () => {
      const { error } = await sb.rpc("set_feedback_status",
        { p_feedback_id: el.dataset.id, p_status: el.dataset.value });
      if (error) return toast(/function|schema cache|does not exist/i.test(error.message || "")
        ? "Feedback inbox is finishing setup (SQL020)." : (error.message || "Could not update."));
      const item = state.adminFeedback.find(f => f.id === el.dataset.id);
      if (item) item.status = el.dataset.value;
      render(); toast(el.dataset.value === "done" ? "Feedback done" : "Marked reviewed");
    },
    "admin-assign": async () => {
      const { error } = await sb.rpc("assign_moderation_report", {
        p_source: el.dataset.source, p_report_id: el.dataset.id, p_assign_to_me: true });
      if (error) return toast(error.message || "Could not assign.");
      toast("Assigned to you"); loadModerationQueue();
    },
    "admin-unassign": async () => {
      const { error } = await sb.rpc("assign_moderation_report", {
        p_source: el.dataset.source, p_report_id: el.dataset.id, p_assign_to_me: false });
      if (error) return toast(error.message || "Could not unassign.");
      toast("Unassigned"); loadModerationQueue();
    },
    "admin-decide-open": () => {
      state.adminDecision = { kind: "report", source: el.dataset.source,
        id: el.dataset.id, action: el.dataset.value, duration: null, reason: "" };
      moderationDecisionSheet();
    },
    "admin-appeal-open": () => {
      state.adminDecision = { kind: "appeal", id: el.dataset.id,
        action: el.dataset.value, duration: null, reason: "" };
      moderationDecisionSheet();
    },
    "admin-duration": () => {
      if (!state.adminDecision) return;
      state.adminDecision.duration = Number(el.dataset.value);
      state.adminDecision.reason = $("#admin-reason")?.value || "";
      moderationDecisionSheet();
    },
    "admin-decide-confirm": async () => {
      const d = state.adminDecision; if (!d) return;
      const reason = $("#admin-reason")?.value.trim() || "";
      const err = $("#admin-decision-error");
      if (reason.length < 3) { if (err) err.textContent = "Write a short reason."; return; }
      if (d.kind === "report" && d.action === "suspend" && !d.duration) {
        if (err) err.textContent = tr("Choose how long. [[suspend]]"); return;
      }
      const { error } = d.kind === "appeal"
        ? await sb.rpc("decide_moderation_appeal", {
            p_appeal_id: d.id, p_overturn: d.action === "overturn", p_reason: reason })
        : await sb.rpc("decide_moderation_report", {
            p_source: d.source, p_report_id: d.id, p_action: d.action,
            p_reason: reason,
            p_duration_days: d.action === "suspend" ? d.duration : null });
      if (error) { if (err) err.textContent = error.message || "Could not save decision."; return; }
      state.adminDecision = null; closeSheet();
      toast(d.kind === "appeal" ? "Appeal decided" : "Decision saved");
      loadModerationQueue(); loadDeck(); loadLikes(); loadMatches(); loadGroups();
    },
    "appeal-submit": async () => {
      const message = $("#appeal-message")?.value.trim() || "";
      state.appealDraft = message;
      const err = $("#appeal-error");
      if (message.length < 10) {
        if (err) err.textContent = "Write a little more (10+ characters)."; return;
      }
      const { error } = await sb.rpc("submit_moderation_appeal", {
        p_action_id: state.accountStatus?.action_id, p_message: message });
      if (error) { if (err) err.textContent = error.message || "Appeal not sent."; return; }
      state.appealDraft = "";
      await loadModerationState(); render(); toast("Appeal sent. Thank you.");
    },
    "snooze-choice": () => { state.snoozeChoice = Number(el.dataset.value); render(); },
    "snooze-confirm": async () => {
      if (!state.snoozeChoice) return toast("Choose how long.");
      const until = new Date(Date.now() + state.snoozeChoice * 86400000).toISOString();
      const { error } = await sb.from("profiles").update({ snoozed_until: until }).eq("id", state.user.id);
      if (error) return toast(/snoozed_until|column|schema cache/i.test(error.message || "")
        ? "Snooze is finishing setup." : error.message);
      state.profile.snoozed_until = until; state.snoozeChoice = null;
      render(); loadDeck(); loadLikes(); toast("Snoozed. Chats and groups still work.");
    },
    "snooze-wake": async () => {
      const { error } = await sb.from("profiles").update({ snoozed_until: null }).eq("id", state.user.id);
      if (error) return toast(/snoozed_until|column|schema cache/i.test(error.message || "")
        ? "Snooze is finishing setup." : error.message);
      state.profile.snoozed_until = null; render(); loadDeck(); loadLikes();
      toast("Welcome back. You are visible again.");
    },
    "unblock": async () => {
      const { error } = await sb.from("blocks").delete()
        .eq("blocker_id", state.user.id).eq("blocked_id", el.dataset.id);
      if (error) return toast(error.message || "Could not unblock.");
      state.blockedIds.delete(el.dataset.id);
      state.blockedProfiles = (state.blockedProfiles || []).filter(x => x.id !== el.dataset.id);
      render(); loadDeck(); loadLikes(); loadMatches(); toast("Unblocked");
    },
    "hint-got-it": () => dismissHint(),
    "hints-replay": () => { replayHints(); },
    "pw-open": () => { state.pwOpen = true; state.pwDone = false; render();
      setTimeout(() => $("#pw-current")?.focus(), 60); },
    "pw-cancel": () => { state.pwOpen = false; render(); },
    "pw-save": () => changePassword(),
    "settings-back": () => { state.pwOpen = false; backToSettingsPanel(); },
    "settings-back2": () => { cleanupVerification();
      if (state.crop?.url?.startsWith("blob:")) URL.revokeObjectURL(state.crop.url);
      state.crop = null; state.editChapter = null;
      Object.keys(editState).forEach(k => delete editState[k]);
      backToSettingsPanel();
    },
    "open-edit": () => {
      state.settingsPanel = false; state.settingsSection = null;
      Object.keys(editState).forEach(k => delete editState[k]);
      if (state.crop?.url?.startsWith("blob:")) URL.revokeObjectURL(state.crop.url);
      state.crop = null; state.editChapter = null; state.myPhotosLoaded = false;
      initEdit(); state.view = "edit"; render(); loadMyPhotos();
    },
    "edit-chapter": () => { captureEditFields(); state.editChapter = el.dataset.value; render(); },
    "edit-chapters": () => { captureEditFields();
      if (state.editChapter && goBackInApp(() => {})) return;
      cleanupVerification();
      if (state.crop?.url?.startsWith("blob:")) URL.revokeObjectURL(state.crop.url);
      state.crop = null; state.editChapter = null; render(); },
    "edit-toggle": () => { captureEditFields();
      editState.draft[el.dataset.value] = !editState.draft[el.dataset.value]; render(); },
    "prompt-toggle": () => { captureEditFields();
      const list = editState.e_prompts, i = list.findIndex(x => x.prompt === el.dataset.value);
      if (i >= 0) list.splice(i, 1);
      else if (list.length >= 3) return toast("Choose 3 prompts only.");
      else list.push({ prompt: el.dataset.value, answer: "" });
      render(); },
    "summary-generate": () => { captureEditFields();
      const ints = (editState.e_interests || []).slice(0, 3).join(", ");
      editState.draft.summary_text =
        `${editState.e_intention || "New people"}${ints ? ` · into ${ints}` : ""}.`;
      editState.draft.summary_visible = false; render(); },
    "summary-approve": () => { captureEditFields();
      if (!editState.draft.summary_text.trim()) return toast("Write a summary first.");
      editState.draft.summary_visible = true; render(); toast("Summary approved"); },
    "summary-hide": () => { captureEditFields();
      editState.draft.summary_visible = false; render(); },
    "photo-add": () => { captureEditFields(); editState.photoSlot = Number(el.dataset.slot);
      state.crop = { target: { slot: editState.photoSlot, replaceId: null } };
      $("#r-photo")?.click(); },
    "photo-menu": () => { captureEditFields(); photoMenuSheet(Number(el.dataset.slot)); },
    "photo-replace": () => { const slot = Number(el.dataset.slot);
      if (slot === 0 && !el.dataset.confirmed && confirmVerifiedMain("photo-replace", slot)) return;
      closeSheet(); editState.photoSlot = slot;
      state.crop = { target: { slot, replaceId: photoAtSlot(slot)?.id || null } };
      render(); setTimeout(() => $("#r-photo")?.click(), 30); },
    "photo-recrop": async () => { const slot = Number(el.dataset.slot), ph = photoAtSlot(slot);
      if (!ph) return;
      if (slot === 0 && !el.dataset.confirmed && confirmVerifiedMain("photo-recrop", slot)) return;
      closeSheet();
      try {
        const src = await resolvePhotoUrl(ph.storage_path || ph.url);
        if (!src) throw new Error("no signed url");
        const img = await new Promise((res, rej) => { const i = new Image();
          i.crossOrigin = "anonymous"; i.onload = () => res(i); i.onerror = rej; i.src = src; });
        state.crop = { file: null, url: src, zoom: 1, x: 0, y: 0,
          natW: img.naturalWidth, natH: img.naturalHeight,
          target: { slot, replaceId: ph.id }, warnings: [], warningsOk: true };
        render();
      } catch { toast("That photo could not be opened. Choose another."); } },
    "photo-make-main": async () => { const slot = Number(el.dataset.slot);
      if (!el.dataset.confirmed && confirmVerifiedMain("photo-make-main", slot)) return;
      const ph = photoAtSlot(slot), main = photoAtSlot(0);
      if (!ph?.id) return;
      try {
        if (main?.id) { main.slot = slot; main.position = slot; }
        ph.slot = 0; ph.position = 0;
        await syncPhotoOrder(); closeSheet(); await loadProfile(); render(); toast("Main photo saved");
      } catch (e) { await loadMyPhotos(); render(); toast(e.message || "Could not save photo."); } },
    "photo-drag-confirm": () => { const ids = pendingPhotoOrder; pendingPhotoOrder = null;
      closeSheet(); if (ids) applyPhotoOrder(ids); },
    "photo-delete": async () => { const slot = Number(el.dataset.slot), ph = photoAtSlot(slot);
      if (!ph) return;
      if (state.myPhotos.length <= 1) return toast("Keep at least one photo.");
      if (slot === 0 && !el.dataset.confirmed && confirmVerifiedMain("photo-delete", slot)) return;
      try {
        if (ph.id) { const { error } = await sb.from("profile_photos").delete().eq("id", ph.id);
          if (error) throw error; }
        if (ph.storage_path) await sb.storage.from("profile-photos").remove([ph.storage_path]);
        state.myPhotos = state.myPhotos.filter(x => x.id !== ph.id);
        state.myPhotos.sort((a,b) => (a.slot ?? a.position) - (b.slot ?? b.position))
          .forEach((x, i) => { x.slot = i; x.position = i; });
        await syncPhotoOrder(); closeSheet(); await loadProfile(); render(); toast("Photo deleted");
      } catch (e) { await loadMyPhotos(); await loadProfile(); render();
        toast(e.message || "Could not delete photo."); } },
    "crop-save": () => saveCropPhoto(el),
    "crop-cancel": () => { if (state.crop?.url?.startsWith("blob:")) URL.revokeObjectURL(state.crop.url);
      state.crop = null; render(); },
    "crop-zoom-in": () => { if (state.crop) { captureFormFields();
      state.crop.zoom = Math.min(3, (state.crop.zoom || 1) + 0.5); render(); } },
    "crop-use-anyway": () => { if (state.crop) { captureFormFields();
      state.crop.warningsOk = true; render(); } },
    "verify-start": () => startVerificationCamera(),
    "verify-capture": () => captureVerification(),
    "verify-retake": () => { cleanupVerification(); startVerificationCamera(); },
    "verify-cancel": () => { cleanupVerification(); render(); },
    "verify-submit": () => submitVerification(),
    "verify-withdraw": () => withdrawVerification(),
    "edit-save": () => saveEdit(el),
    "theme": () => { captureFeedback(); localStorage.setItem("chanceV2Theme", el.dataset.value); applyTheme(); render(); },
    "logout": async () => { const {error}=await sb.auth.signOut(); if(error) toast("Could not log out. Try again."); },
    "delete-account": () => deleteAccountSheet(),
    "delete-confirm": () => deleteAccount(),
    "retry": () => retryLoad(),
    "retry-deck": () => loadDeck(),
    "likes-retry": () => loadLikes(),
    "matches-retry": () => loadMatches(),
    "pass": () => swipe(false), "like": () => swipe(true),
    "text-like": () => textSheet(state.deck[state.deckIdx]),
    "text-send": () => { const t = $("#like-text").value.trim();
      if (!t) return;
      const personId = el.dataset.id;
      closeSheet(); swipePerson(personId, true, t); },
    "open-profile": () => { const person = state.deck[state.deckIdx]; if (!person) return;
      profileSheet(person,
      `<div class="swipe-actions" style="position:static">
        <button class="act-pass" data-act="profile-pass" data-id="${esc(person.id)}">Pass</button>
        <button class="act-text" data-act="profile-text" data-id="${esc(person.id)}">Text</button>
        <button class="act-like" data-act="profile-like" data-id="${esc(person.id)}">Like</button></div>`); },
    "profile-pass": () => { const id = el.dataset.id; closeSheet(); swipePerson(id, false); },
    "profile-like": () => { const id = el.dataset.id; closeSheet(); swipePerson(id, true); },
    "profile-text": () => textSheet(state.deck.find(x => x.id === el.dataset.id) || state.sheetPerson),
    "profile-photo": () => {
      const person = state.sheetPerson; if (!person) return;
      const photos = photosOf(person); if (photos.length < 2) return;
      const rect = el.getBoundingClientRect();
      const left = (e.clientX - rect.left) < rect.width / 2;
      const next = (state.sheetPhotoIdx + (left ? -1 : 1) + photos.length) % photos.length;
      profileSheet(person, state.sheetActions, next);
    },
    "open-filters": () => filtersSheet(),
    "filters-apply": () => {
      let ageMin = $("#flt-min").value ? Math.floor(Number($("#flt-min").value)) : null;
      let ageMax = $("#flt-max").value ? Math.floor(Number($("#flt-max").value)) : null;
      if (ageMin) ageMin = Math.max(18, Math.min(99, ageMin));
      if (ageMax) ageMax = Math.max(18, Math.min(99, ageMax));
      if (ageMin && ageMax && ageMax < ageMin) [ageMin, ageMax] = [ageMax, ageMin];
      state.filters = {
        ageMin, ageMax,
        verified: $("#flt-verified").classList.contains("on"),
        interests: editState.flt_interests || [],
      };
      localStorage.setItem("chanceV2Filters3", JSON.stringify(state.filters));
      closeSheet(); loadDeck();
    },
    "filters-clear": () => {
      $("#flt-min").value = ""; $("#flt-max").value = "";
      $("#flt-verified").classList.remove("on");
      editState.flt_interests = [];
      document.querySelectorAll('[data-chip="flt_interests"]').forEach(c => c.classList.remove("on"));
    },
    "like-back": () => likeBack(el.dataset.id, true),
    "like-pass": () => likeBack(el.dataset.id, false),
    "like-profile": () => profileSheet(state.likes.find(x => x.id === el.dataset.id),
      `<div class="like-actions">
        <button class="btn ghost" data-act="like-profile-pass" data-id="${esc(el.dataset.id)}">Pass</button>
        <button class="btn primary" data-act="like-profile-back" data-id="${esc(el.dataset.id)}">Like back</button></div>`),
    "like-profile-pass": () => { const id = el.dataset.id; closeSheet(); likeBack(id, false); },
    "like-profile-back": () => { const id = el.dataset.id; closeSheet(); likeBack(id, true); },
    "like-photo": () => {
      const person = state.likes.find(x => x.id === el.dataset.id); if (!person) return;
      const photos = photosOf(person); if (photos.length < 2) return;
      const rect = el.getBoundingClientRect();
      const left = (e.clientX - rect.left) < rect.width / 2;
      const cur = state.likePhotoIdx[person.id] || 0;
      state.likePhotoIdx[person.id] = (cur + (left ? -1 : 1) + photos.length) % photos.length;
      render();
    },
    "open-chat": () => openChat(el.dataset.id),
    "chat-load-older": () => loadOlderChat(),
    "group-load-older": () => loadOlderGroup(),
    "chat-back": () => goBackInApp(() => { cleanupVoice(); if (state.channel && sb) { sb.removeChannel(state.channel); state.channel=null; } state.view = "app"; state.tab = "matches"; render(); loadMatches(); }),
    "chat-profile": () => profileSheet(state.chat.person),
    "chat-menu": () => chatMenuSheet(),
    "chat-delete": () => openSheet(`<h3>Delete chat?</h3>
      <p>The match and messages are deleted for both of you.</p>
      <button class="btn danger" data-act="chat-delete-confirm">Delete chat</button>
      <button class="btn ghost" data-act="sheet-close">Cancel</button>`),
    "chat-delete-confirm": () => deleteChat(),
    "chat-block": () => blockPerson((state.sheetMatch || state.chat)?.person, () => { state.view="app"; state.tab="matches"; render(); }),
    "chat-report": () => reportSheet((state.sheetMatch || state.chat)?.person),
    "sheet-block": () => blockPerson(state.sheetPerson, () => render()),
    "sheet-report": () => reportSheet(state.sheetPerson),
    "report-reason": () => reportPerson(state.sheetPerson, el.dataset.value),
    "go-likes": () => { state.tab = "matches"; state.matchesTab = "likes"; state.notifyDots.likes = false; state.view = "app"; render(); loadLikes(); },
    "group-example": () => {
      const g = EXAMPLE_GROUPS.find(x => x.name === el.dataset.name); if (!g) return;
      openSheet(`<h3>${esc(g.name)}</h3>
        <p class="note" style="text-align:left">${esc(g.kind)} · ${esc(g.area)} · ${esc(g.when)} · ${esc(g.privacy)}</p>
        <p class="note" style="text-align:left">Example group.</p>
        <button class="btn ghost" data-act="sheet-close">Close</button>`);
    },
    "place": () => placeSheet(el.dataset.name),
    "crop-centre": () => { if (state.crop) { captureFormFields(); state.crop.x = 0; state.crop.y = 0; state.crop.zoom = 1; render(); } },
    "chat-plus": () => matchPlacePicker(),
    "chat-place-send": async () => {
      const chatRef = state.chat;
      const { data, error } = await sb.from("messages").insert({
        match_id: chatRef.matchId, sender_id: state.user.id,
        body: `📍 Date place: ${el.dataset.name}` })
        .select("id,match_id,sender_id,body,created_at").single();
      if (error) return toast(error.message || "Not sent.");
      closeSheet(); toast("Date place sent");
      if (state.chat === chatRef && !state.messages.some(m => m.id === data.id)) {
        state.messages.push(data); render(); scrollChat();
      }
      loadMatches();
    },
    "chat-msg-delete": async () => {
      const msg = state.messages.find(m => m.id === el.dataset.id);
      const { error } = await sb.from("messages").delete().eq("id", el.dataset.id);
      if (error) return toast(/policy|permission/i.test(error.message || "")
        ? "Delete is not ready yet." : error.message);
      if (msg?.audio_path) { signedVoiceUrls.delete(msg.audio_path);
        sb.storage.from("voice-messages").remove([msg.audio_path]).catch(() => {}); }
      state.messages = state.messages.filter(m => m.id !== el.dataset.id);
      closeSheet(); render(); loadMatches();
    },
    "voice-start": () => startVoice(el.dataset.group === "1"),
    "voice-stop": () => stopVoiceRecording(),
    "voice-cancel": () => cancelVoice(),
    "voice-preview-play": () => toggleVoicePreview(),
    "voice-send": () => sendVoice(),
    "voice-play": () => toggleVoicePlay(el.dataset.id),
    "voice-speed": () => cycleVoiceSpeed(el.dataset.id),
    "chat-msg-hide": () => {
      const hidden = safeJsonSet("chanceV2HiddenMsgs");
      hidden.add(el.dataset.id);
      localStorage.setItem("chanceV2HiddenMsgs", JSON.stringify([...hidden]));
      state.messages = state.messages.filter(m => m.id !== el.dataset.id);
      closeSheet(); render();
    },
    "chat-row-menu": () => {
      state.sheetMatch = state.matches.find(m => m.matchId === el.dataset.id);
      if (!state.sheetMatch) return;
      openSheet(`<h3>${esc(state.sheetMatch.person.first_name)}</h3>
        <button class="menu-row danger" data-act="chat-delete">Delete chat</button>
        <button class="menu-row danger" data-act="chat-row-block">Block</button>
        <button class="menu-row" data-act="chat-row-report">Report spam</button>
        <button class="btn ghost" data-act="sheet-close">Cancel</button>`);
    },
    "chat-row-report": () => reportSheet(state.sheetMatch.person),
    "chat-row-block": () => blockPerson(state.sheetMatch.person, () => render()),
    "place-filters": () => placeFiltersSheet(),
    "place-clear": () => { state.placeQuery = ""; render(); },
    "place-filters-apply": () => {
      state.placeKinds = editState.p_kinds || [];
      state.placeVibes = editState.p_vibes || [];
      state.placeBudget = editState.p_budget || null;
      state.placeDistance = editState.p_distance || null;
      state.placeWhen = editState.p_when || null;
      state.placeDuration = editState.p_duration || null;
      closeSheet(); render();
    },
    "place-filters-clear": () => {
      editState.p_kinds = []; editState.p_vibes = [];
      editState.p_budget = null; editState.p_distance = null;
      editState.p_when = null; editState.p_duration = null;
      document.querySelectorAll('[data-chip^="p_"]')
        .forEach(c => { c.classList.remove("on"); c.setAttribute("aria-pressed", false); });
    },
    "place-clear-all": () => {
      state.placeQuery = ""; state.placeKinds = []; state.placeVibes = [];
      state.placeBudget = null; state.placeDistance = null;
      state.placeWhen = null; state.placeDuration = null; state.placeSavedOnly = false;
      render();
    },
    "place-save": () => {
      const saved = savedPlaces(), i = saved.indexOf(el.dataset.name);
      if (i >= 0) saved.splice(i, 1); else saved.push(el.dataset.name);
      localStorage.setItem("chanceV2SavedPlaces", JSON.stringify(saved));
      if ($("#sheet-root").innerHTML) {
        if (state.sheetPlace === el.dataset.name && $("#place-send-confirm")) placeSendSheet(el.dataset.name);
        else placeSheet(el.dataset.name);
      } else render();
      toast(i >= 0 ? "Removed from saved" : "Place saved");
    },
    "language-set": () => {
      captureFeedback();
      if (window.ChanceI18n) window.ChanceI18n.setLang(el.dataset.value);
      closeSheet(); render(); toast("Language saved");
    },
    "sheet-close": () => closeSheetFromUser(),
    "sheet-back": () => closeSheetFromUser(),
  };
  if (!actions[act] || el.disabled) return;
  const guarded = new Set([
    "login","signup","forgot","recovery-save","group-join","group-create",
    "request-approve","request-decline","group-place-send",
    "place-send-confirm","chat-place-send","group-leave-confirm","group-delete-confirm",
    "group-report","group-msg-delete","group-msg-report","group-cancel-request",
    "group-remove-member","logout","delete-confirm","edit-save",
    "chat-delete-confirm","chat-block","chat-row-block","sheet-block","group-msg-block",
    "report-reason","like-back","like-pass","like-profile-pass","like-profile-back",
    "voice-send","chat-msg-delete","crop-save","photo-make-main","photo-drag-confirm","photo-delete",
    "feedback-send","snooze-confirm","snooze-wake","unblock",
    "admin-assign","admin-unassign","admin-decide-confirm","appeal-submit",
  ]);
  if (guarded.has(act)) el.disabled = true;
  try {
    const result = actions[act]();
    if (result?.finally) result.finally(() => { if (el.isConnected) el.disabled = false; });
    else if (guarded.has(act) && el.isConnected) el.disabled = false;
  } catch (err) {
    if (el.isConnected) el.disabled = false;
    throw err;
  }
});

document.addEventListener("keydown", e => {
  if (e.key === "Tab") {
    const root = $("#sheet-root .sheet") ||
      (state.settingsPanel ? $(".settings-panel") : null);
    if (root) {
      const items = focusableIn(root);
      if (!items.length) { e.preventDefault(); root.focus?.(); return; }
      const first = items[0], last = items[items.length - 1];
      if (!root.contains(document.activeElement)) {
        e.preventDefault(); (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault(); first.focus();
      }
    }
  }
  if (e.key === "Escape") {
    if ($("#sheet-root").innerHTML) closeSheetFromUser();
    else if (state.settingsPanel) closeSettingsPanel();
  }
  if (e.key === "Enter" && ["login","signup","forgot","recovery"].includes(state.view)
      && e.target.tagName === "INPUT") {
    e.preventDefault();
    const btn = document.querySelector(".auth .btn.primary");
    if (btn && !btn.disabled) btn.click();
  }
  if (e.target.id === "swipe-photo" && ["ArrowLeft","ArrowRight","Enter"].includes(e.key)) {
    e.preventDefault();
    const person = state.deck[state.deckIdx], photos = person ? photosOf(person) : [];
    if (e.key === "Enter") document.querySelector('[data-act="open-profile"]')?.click();
    else if (photos.length > 1) {
      state.photoIdx = (state.photoIdx + (e.key === "ArrowLeft" ? -1 : 1) + photos.length) % photos.length;
      render();
    }
  }
  if ((e.key === "Enter" || e.key === " ") && e.target.classList?.contains("place-bubble")) {
    e.preventDefault(); e.target.click();
  }
  if (e.key === "Enter" && e.target.id === "chat-input" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    const form = e.target.closest("form");
    if (form) form.requestSubmit();
  }
});
document.addEventListener("error", e => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement)) return;
  if (img.dataset.photoPath) { photoImgError(img); return; }
  const swipe = img.closest("#swipe-photo");
  if (swipe) {
    swipe.innerHTML = `<div class="swipe-initials">${esc(img.dataset.initial || "?")}</div>`;
  } else img.remove();
}, true);
