/* Chance Version 1 — frontend only.
   TODO (Supabase): auth, profiles, likes/matches, messages, groups,
   blocks/reports, photo upload to profile-photos bucket, snooze,
   delete account. Until then everything is local + example data. */
(function () {
  "use strict";
  var D = window.ChanceData;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  var store = {
    get: function (k, fallback) {
      try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; }
      catch (e) { return fallback; }
    },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };

  var profile = store.get("chanceV1Profile", null);
  var settings = store.get("chanceV1Settings", { darkMode: false, language: "", voiceMessages: true });
  var state = store.get("chanceV1State", {
    seen: {}, joined: {}, requested: {}, blocked: {},
    matchMessages: {}, groupMessages: {}, snooze: "", myGroups: [], archived: {}
  });
  if (!state.myGroups) { state.myGroups = []; }
  if (!state.archived) { state.archived = {}; }
  if (!state.adminDecisions) { state.adminDecisions = {}; }
  var draft = { gender: "", interests: [], lookingFor: "", lookingForPeople: [], photo: "", useInitials: false };
  var chatContext = null; // {type:"match"|"group", id, title, subtitle, color, backPage}


  var originalText = new WeakMap();
  function applyLanguage() {
    var lang = settings.language || (profile && profile.language) || "English";
    var dict = (window.ChanceI18n && window.ChanceI18n[lang]) || {};
    document.documentElement.lang = { English: "en", Polski: "pl", "O'zbekcha": "uz", "Русский": "ru", "Українська": "uk" }[lang] || "en";
    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    var nodes = [];
    while (walker.nextNode()) { nodes.push(walker.currentNode); }
    nodes.forEach(function (node) {
      if (!originalText.has(node)) { originalText.set(node, node.nodeValue); }
      var orig = originalText.get(node);
      var trimmed = orig.trim();
      if (dict[trimmed]) { node.nodeValue = orig.replace(trimmed, dict[trimmed]); }
      else { node.nodeValue = orig; }
    });
    document.querySelectorAll("input[placeholder]").forEach(function (input) {
      if (!input.dataset.origPlaceholder) { input.dataset.origPlaceholder = input.placeholder; }
      var ph = input.dataset.origPlaceholder;
      input.placeholder = dict[ph] || ph;
    });
  }
  function saveAll() {
    store.set("chanceV1Profile", profile);
    store.set("chanceV1Settings", settings);
    store.set("chanceV1State", state);
  }
  function toast(msg) {
    var t = $("toast"); t.textContent = msg; t.classList.add("show");
    setTimeout(function () { t.classList.remove("show"); }, 2600);
  }
  function showScreen(id) {
    document.querySelectorAll(".screen").forEach(function (s) { s.classList.remove("active"); });
    $(id).classList.add("active");
    window.scrollTo(0, 0);
  }
  function showPage(id) {
    document.querySelectorAll(".page").forEach(function (p) { p.classList.remove("active"); });
    $(id).classList.add("active");
    document.querySelectorAll(".nav-btn").forEach(function (b) {
      b.classList.toggle("active", b.dataset.page === id);
    });
    $("bottom-nav").style.display = id === "page-chat" ? "none" : "flex";
    renderSubPanel(id);
    window.scrollTo(0, 0);
  }

  /* ---------- Upper panel: each main section has 2 pages, book-style ---------- */
  var subTabs = {
    "page-home": [{ id: "home-swipe", label: "Swipe" }, { id: "home-discover", label: "Discover" }],
    "page-groups": [{ id: "groups-explore", label: "Explore" }, { id: "groups-mine", label: "My groups" }],
    "page-matches": [{ id: "matches-main", label: "Chats" }, { id: "matches-archive", label: "Archive" }]
  };
  var currentPage = "page-home";
  var currentSub = { "page-home": "home-swipe", "page-groups": "groups-explore", "page-matches": "matches-main" };
  function renderSubPanel(pageId) {
    currentPage = pageId;
    var panel = $("sub-panel");
    var tabs = subTabs[pageId];
    if (!tabs) { panel.style.display = "none"; return; }
    panel.style.display = "flex";
    panel.innerHTML = tabs.map(function (t) {
      return '<button class="sub-btn' + (currentSub[pageId] === t.id ? " active" : "") +
        '" data-sub="' + t.id + '">' + t.label + "</button>";
    }).join("");
    panel.querySelectorAll("[data-sub]").forEach(function (b) {
      b.addEventListener("click", function () { switchSub(pageId, b.dataset.sub); });
    });
    tabs.forEach(function (t) { $(t.id).hidden = currentSub[pageId] !== t.id; });
    applyLanguage();
  }
  function switchSub(pageId, subId) {
    var tabs = subTabs[pageId];
    var from = tabs.findIndex(function (t) { return t.id === currentSub[pageId]; });
    var to = tabs.findIndex(function (t) { return t.id === subId; });
    if (from === to) { return; }
    currentSub[pageId] = subId;
    renderSubPanel(pageId);
    var el = $(subId);
    el.classList.remove("book-next", "book-prev");
    void el.offsetWidth; // restart animation, page opens like a book
    el.classList.add(to > from ? "book-next" : "book-prev");
    if (subId === "home-discover") { renderDiscover(); }
    if (subId === "groups-explore" || subId === "groups-mine") { renderGroups(); }
    if (subId === "matches-main" || subId === "matches-archive") { renderMatches(); }
  }

  /* Swipe anywhere on the screen to turn the page, like a book:
     Swipe -> Discover -> Explore -> My groups -> Chats -> Archive */
  var pageOrder = [
    { page: "page-home", sub: "home-swipe" },
    { page: "page-home", sub: "home-discover" },
    { page: "page-groups", sub: "groups-explore" },
    { page: "page-groups", sub: "groups-mine" },
    { page: "page-matches", sub: "matches-main" },
    { page: "page-matches", sub: "matches-archive" }
  ];
  function goToOrder(index) {
    if (index < 0 || index >= pageOrder.length) { return; }
    var target = pageOrder[index];
    var currentIndex = pageOrder.findIndex(function (x) {
      return x.page === currentPage && x.sub === currentSub[currentPage];
    });
    if (target.page !== currentPage) {
      currentSub[target.page] = target.sub;
      showPage(target.page);
      var el = $(target.sub);
      el.classList.remove("book-next", "book-prev");
      void el.offsetWidth;
      el.classList.add(index > currentIndex ? "book-next" : "book-prev");
      if (target.sub === "home-discover") { renderDiscover(); }
      if (target.page === "page-groups") { renderGroups(); }
      if (target.page === "page-matches") { renderMatches(); }
    } else {
      switchSub(target.page, target.sub);
    }
  }
  var touchStartX = null, touchStartY = null;
  document.addEventListener("touchstart", function (e) {
    if (!$("screen-app").classList.contains("active")) { return; }
    if (currentPage === "page-chat" || currentPage === "page-settings") { return; }
    if (e.target.closest(".date-panel, input, textarea, select")) { return; }
    touchStartX = e.changedTouches[0].clientX;
    touchStartY = e.changedTouches[0].clientY;
  }, { passive: true });
  function currentSubEl() { return $(currentSub[currentPage]); }
  document.addEventListener("touchmove", function (e) {
    if (touchStartX === null) { return; }
    var dx = e.changedTouches[0].clientX - touchStartX;
    var dy = e.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy)) { return; }
    var el = currentSubEl();
    var progress = Math.min(Math.abs(dx) / 220, 1);
    el.classList.add("page-dragging");
    el.classList.remove("page-settling");
    el.style.transform = "translateX(" + dx * 0.45 + "px) scale(" + (1 - progress * 0.05) + ")";
    el.style.filter = "blur(" + progress * 7 + "px)";
    el.style.opacity = String(1 - progress * 0.45);
  }, { passive: true });
  document.addEventListener("touchend", function (e) {
    if (touchStartX === null) { return; }
    var dragEl = currentSubEl();
    dragEl.classList.remove("page-dragging");
    dragEl.classList.add("page-settling");
    dragEl.style.transform = ""; dragEl.style.filter = ""; dragEl.style.opacity = "";
    setTimeout(function () { dragEl.classList.remove("page-settling"); }, 380);
    var dx = e.changedTouches[0].clientX - touchStartX;
    var dy = e.changedTouches[0].clientY - touchStartY;
    touchStartX = null; touchStartY = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.4) { return; }
    var index = pageOrder.findIndex(function (x) {
      return x.page === currentPage && x.sub === currentSub[currentPage];
    });
    goToOrder(dx < 0 ? index + 1 : index - 1); // swipe left = next page, right = back
  }, { passive: true });
  function initial(name) { return (name || "?").trim().charAt(0).toUpperCase() || "?"; }
  function applyTheme() {
    document.body.classList.toggle("dark-mode", !!settings.darkMode);
    $("s-dark").classList.toggle("on", !!settings.darkMode);
    var voiceOn = settings.voiceMessages !== false;
    $("s-voice").classList.toggle("on", voiceOn);
    $("chat-mic").classList.toggle("off", !voiceOn);
    $("chat-mic").title = voiceOn ? "Voice message" : "Voice messages are off in Settings";
  }
  function applyAvatar() {
    var btn = $("avatar-btn");
    if (profile && profile.photo) {
      btn.textContent = ""; btn.style.backgroundImage = "url(" + profile.photo + ")";
    } else {
      btn.style.backgroundImage = "none";
      btn.textContent = profile ? initial(profile.name) : "?";
    }
    var s = $("s-avatar");
    if (profile && profile.photo) {
      s.textContent = ""; s.style.backgroundImage = "url(" + profile.photo + ")";
    } else {
      s.style.backgroundImage = "none";
      s.textContent = profile ? initial(profile.name) : "?";
    }
    if (profile) {
      $("s-name").textContent = profile.name + (profile.age ? ", " + profile.age : "");
      $("s-summary").textContent = [profile.location,
        profile.lookingForPeople && profile.lookingForPeople.length
          ? "Looking for: " + profile.lookingForPeople.join(", ") : "Who are you looking for? Not chosen yet",
        profile.lookingFor].filter(Boolean).join(" · ");
    }
  }

  /* ---------- navigation ---------- */
  document.querySelectorAll("[data-go]").forEach(function (b) {
    b.addEventListener("click", function () { showScreen(b.dataset.go); });
  });
  document.querySelectorAll(".nav-btn").forEach(function (b) {
    b.addEventListener("click", function () { showPage(b.dataset.page); });
  });
  $("avatar-btn").addEventListener("click", function () { showPage("page-settings"); });

  function enterApp() {
    showScreen("screen-app"); showPage("page-home");
    applyAvatar(); renderSettingsLooking(); renderHome(); renderGroups(); renderMatches();
  }

  /* ---------- auth (local only) ---------- */
  $("login-btn").addEventListener("click", function () {
    if (!$("login-email").value.trim() || !$("login-password").value) {
      $("login-error").textContent = "Write your email and password."; return;
    }
    $("login-error").textContent = "";
    if (profile) { enterApp(); } else { showScreen("screen-profile"); }
  });
  document.querySelectorAll("[data-toggle-password]").forEach(function (b) {
    b.addEventListener("click", function () {
      var input = $(b.dataset.togglePassword);
      if (!input) { return; }
      var show = input.type === "password";
      input.type = show ? "text" : "password";
      b.textContent = show ? "Hide" : "Show";
      b.setAttribute("aria-label", show ? "Hide password" : "Show password");
    });
  });
  $("signup-btn").addEventListener("click", function () {
    var name = $("signup-name").value.trim();
    var email = $("signup-email").value.trim();
    var pw = $("signup-password").value;
    var err = "";
    if (name.length < 2) { err = "Write your first name."; }
    else if (!email || email.indexOf("@") < 0) { err = "Write a real email address."; }
    else if (pw.length < 8 || !/[A-Z]/.test(pw) || !/[a-z]/.test(pw) || !/[0-9]/.test(pw)) {
      err = "Password: at least 8 characters, including uppercase, lowercase and a number.";
    }
    else if ($("signup-confirm").value !== pw) { err = "Passwords do not match."; }
    $("signup-error").textContent = err;
    if (err) { return; }
    if (!$("p-name").value.trim()) {
      $("p-name").value = name;
      $("p-photo-preview").textContent = initial(name);
    }
    showScreen("screen-profile"); updateReview();
  });
  $("reset-btn").addEventListener("click", function () {
    var email = $("reset-email").value.trim();
    if (!email || email.indexOf("@") < 0) {
      $("reset-error").textContent = "Write your account email address.";
      $("reset-success").hidden = true; return;
    }
    $("reset-error").textContent = "";
    var ok = $("reset-success");
    ok.hidden = false;
    ok.textContent = "If an account exists for " + email + ", a reset link is on its way. " +
      "(Example version: no real email is sent until the backend is connected.)";
  });

  /* ---------- profile form ---------- */
  var langSel = $("p-language"), sLang = $("s-language");
  langSel.addEventListener("change", function () { settings.language = langSel.value; sLang.value = langSel.value; saveAll(); applyLanguage(); });
  D.languages.forEach(function (l) {
    langSel.insertAdjacentHTML("beforeend", "<option>" + esc(l) + "</option>");
    sLang.insertAdjacentHTML("beforeend", "<option>" + esc(l) + "</option>");
  });
  if (settings.language) { langSel.value = settings.language; sLang.value = settings.language; }
  applyLanguage();

  function chipGroup(container, values, multi, onChange, multiArray) {
    container.innerHTML = "";
    values.forEach(function (v) {
      var b = document.createElement("button");
      b.className = "chip"; b.textContent = v; b.dataset.value = v;
      if (multi && multiArray && multiArray.indexOf(v) >= 0) { b.classList.add("selected"); }
      b.addEventListener("click", function () {
        if (multi) {
          var arr = multiArray || draft.interests;
          var i = arr.indexOf(v);
          if (i >= 0) { arr.splice(i, 1); b.classList.remove("selected"); }
          else { arr.push(v); b.classList.add("selected"); }
          if (onChange) { onChange(arr); }
        } else {
          container.querySelectorAll(".chip").forEach(function (c) { c.classList.remove("selected"); });
          b.classList.add("selected"); onChange(v);
        }
      });
      container.appendChild(b);
    });
  }
  chipGroup($("p-gender"), ["Man", "Woman", "Other"], false, function (v) { draft.gender = v; });
  chipGroup($("p-looking-people"), D.lookingForPeople, true, null, draft.lookingForPeople);
  chipGroup($("p-looking"), D.lookingFor, false, function (v) { draft.lookingFor = v; });

  var interestsBox = $("p-interests");
  D.interestGroups.forEach(function (g) {
    var label = document.createElement("div");
    label.className = "interest-group-label"; label.textContent = g.label;
    interestsBox.appendChild(label);
    var row = document.createElement("div"); row.className = "chip-row";
    interestsBox.appendChild(row);
    chipGroup(row, g.items, true, null, draft.interests);
  });

  $("p-name").addEventListener("input", function () {
    if (!draft.photo) { $("p-photo-preview").textContent = initial(this.value); }
  });
  $("p-photo").addEventListener("change", function () {
    var file = this.files && this.files[0];
    if (!file) { return; }
    if (file.size > 5 * 1024 * 1024) { toast("Photo is too big — max 5 MB."); return; }
    var reader = new FileReader();
    reader.onload = function () {
      draft.photo = reader.result; draft.useInitials = false;
      var prev = $("p-photo-preview");
      prev.textContent = ""; prev.style.backgroundImage = "url(" + draft.photo + ")";
      $("p-photo-caption").textContent = "Your photo";
      $("p-photo-note").textContent = "Your own photo. Good — clear and facing the camera.";
    };
    reader.readAsDataURL(file);
  });
  $("p-initials").addEventListener("click", function () {
    draft.photo = ""; draft.useInitials = true;
    var prev = $("p-photo-preview");
    prev.style.backgroundImage = "none";
    prev.textContent = initial($("p-name").value);
    $("p-photo-caption").textContent = "Using initials";
    $("p-photo-note").textContent = "Using initials — no photo yet. You can add your own photo later.";
  });

  function updateReview() {
    var name = $("p-name").value.trim(), age = $("p-age").value.trim();
    var loc = $("p-location").value.trim(), bio = $("p-bio").value.trim();
    var parts = [];
    if (name) { parts.push(name + (age ? ", " + age : "")); }
    if (draft.gender) { parts.push(draft.gender); }
    if (loc) { parts.push(loc + " area"); }
    if (draft.photo) { parts.push("own photo"); }
    else if (draft.useInitials) { parts.push("initials, no photo yet"); }
    if (bio) { parts.push("\u201C" + bio + "\u201D"); }
    if (draft.interests.length) { parts.push(draft.interests.join(" · ")); }
    if ($("p-studies").value.trim()) { parts.push($("p-studies").value.trim()); }
    if (draft.lookingForPeople.length) { parts.push("Looking for: " + draft.lookingForPeople.join(", ")); }
    if (draft.lookingFor) { parts.push("What I'm looking for: " + draft.lookingFor); }
    $("profile-review").textContent = parts.length
      ? parts.join(" — ")
      : "Your profile preview will appear here as you fill it in.";
    var done = [langSel.value, name, age, draft.gender, loc,
      (draft.photo || draft.useInitials) ? "x" : "",
      draft.interests.length ? "x" : "",
      draft.lookingForPeople.length ? "x" : "", draft.lookingFor]
      .filter(Boolean).length;
    $("profile-progress").style.width = Math.max(12, Math.round(done / 9 * 100)) + "%";
  }
  ["p-language","p-name","p-age","p-location","p-bio","p-studies"].forEach(function (id) {
    $(id).addEventListener("input", updateReview);
    $(id).addEventListener("change", updateReview);
  });
  $("screen-profile").addEventListener("click", function () {
    setTimeout(updateReview, 0);
  });

  $("profile-save").addEventListener("click", function () {
    var name = $("p-name").value.trim();
    var age = parseInt($("p-age").value, 10);
    var location = $("p-location").value.trim();
    var err = "";
    if (!langSel.value) { err = "Choose your language."; }
    else if (!name) { err = "Write your name."; }
    else if (!age || age < 18 || age > 100) { err = "Write your real age (18+)."; }
    else if (!draft.gender) { err = "Choose Man, Woman or Other."; }
    else if (!location) { err = "Write where you live."; }
    else if (!draft.photo && !draft.useInitials) { err = "Choose your own photo, or use initials."; }
    else if (draft.interests.length < 1) { err = "Choose at least 1 interest."; }
    else if (!draft.lookingForPeople.length) { err = "Choose who you are looking for: Men, Women or Others."; }
    else if (!draft.lookingFor) { err = "Choose what you are looking for."; }
    $("profile-error").textContent = err;
    if (err) { return; }
    profile = {
      name: name, age: age, gender: draft.gender, location: location,
      photo: draft.photo, useInitials: draft.useInitials,
      interests: draft.interests.slice(), bio: $("p-bio").value.trim(), studiesWork: $("p-studies").value.trim(),
      lookingFor: draft.lookingFor, lookingForPeople: draft.lookingForPeople.slice(),
      language: langSel.value
    };
    settings.language = langSel.value; sLang.value = langSel.value;
    saveAll(); applyLanguage(); renderSettingsLooking(); enterApp(); toast("Profile saved on this device.");
  });

  /* ---------- Home ---------- */
  function lookingForPeople() {
    return (profile && profile.lookingForPeople) || [];
  }
  function feedProfiles() {
    // Strict: only the genders he chose, never his own profile,
    // never fill the feed with wrong-gender profiles.
    return D.profiles.filter(function (p) {
      return p.id !== "me" && D.matchesLookingFor(p.gender, lookingForPeople());
    });
  }
  function nextProfile() {
    return feedProfiles().find(function (p) {
      return !state.seen[p.id] && !state.blocked[p.id];
    }) || null;
  }
  function renderHome() {
    var banner = $("verify-banner"); if (banner) { banner.innerHTML = ""; }
    var box = $("home-card");
    var p = nextProfile();
    if (!p) {
      if (!lookingForPeople().length) {
        box.innerHTML = '<div class="card empty"><div class="profile-name">Who are you looking for?</div>' +
          "<p>Choose Men, Women or Others first. Your feed will only show the people you choose — nothing is chosen for you.</p>" +
          '<button class="btn btn-primary" id="home-choose">Choose in Settings</button></div>';
        $("home-choose").addEventListener("click", function () { showPage("page-settings"); });
        return;
      }
      box.innerHTML = '<div class="card empty"><div class="profile-name">No more profiles for now</div>' +
        "<p>You are looking for: " + esc(lookingForPeople().join(", ")) +
        ". No new profiles match that choice right now. We will not show you other people to fill the feed.</p>" +
        '<button class="btn btn-secondary" id="home-change">Change who I\'m looking for</button>' +
        '<button class="btn btn-ghost" id="home-again">See examples again</button></div>';
      $("home-change").addEventListener("click", function () { showPage("page-settings"); });
      $("home-again").addEventListener("click", function () {
        state.seen = {}; saveAll(); renderHome();
      });
      return;
    }
    var seenCount = Object.keys(state.seen).length;
    if (profile && !profile.verified && seenCount > 0 && seenCount % 3 === 0 && state.verifyCardAt !== seenCount) {
      box.innerHTML =
        '<div class="profile-card">' +
        '<div class="profile-avatar" style="background:var(--sage)">✓</div>' +
        '<div class="profile-name">Verify your photo</div>' +
        '<div class="profile-meta">Chance safety</div>' +
        '<p>Take a live photo, so people can trust your pictures really belong to you. You get a ✓ Verified photo badge.</p>' +
        '<div class="swipe-row"><button class="swipe-btn" id="verify-later">Later</button>' +
        '<button class="swipe-btn like" id="verify-now">✓ Verify now</button></div>' +
        '<p class="small-note">Optional — but verified profiles are trusted more.</p></div>';
      $("verify-later").addEventListener("click", function () {
        state.verifyCardAt = seenCount; saveAll(); renderHome();
      });
      $("verify-now").addEventListener("click", function () {
        showPage("page-settings");
        var c = $("verify-card"); if (c) { c.scrollIntoView({ behavior: "smooth" }); }
      });
      return;
    }
    box.innerHTML =
      '<div class="profile-card">' +
      '<div class="profile-avatar" style="background:' + esc(p.color) + '">' + esc(initial(p.name)) + "</div>" +
      '<div class="profile-name">' + esc(p.name) + ", " + p.age + (p.verified ? ' <span class="verified-badge">✓ Verified photo</span>' : "") + "</div>" +
      '<div class="profile-meta">' + esc(p.area) + " · " + esc(p.distance) + "</div>" +
      "<div>" + esc(p.studiesWork) + "</div>" +
      '<div class="tag-row">' + p.interests.map(function (i) {
        return '<span class="tag">' + esc(i) + "</span>";
      }).join("") + "</div>" +
      '<div class="small-note">What I\'m looking for: ' + esc(p.lookingFor) + "</div>" +
      '<div class="prompt-box"><div class="prompt-q">' + esc(p.promptQ) + "</div><div>" +
      esc(p.promptA) + "</div></div>" +
      '<div class="swipe-row"><button class="swipe-btn" id="pass-btn">✕ Pass</button>' +
      '<button class="swipe-btn like" id="like-btn">♡ Like</button></div>' +
      '<div class="safety-row"><button id="block-btn">Block</button>' +
      '<button id="report-btn">Report</button></div>' +
      '<p class="small-note">Example profile</p></div>';
    $("pass-btn").addEventListener("click", function () {
      state.seen[p.id] = "pass"; saveAll(); renderHome();
    });
    $("like-btn").addEventListener("click", function () {
      state.seen[p.id] = "like"; saveAll();
      var isMatch = D.matches.some(function (m) { return m.profileId === p.id; });
      toast(isMatch ? "It's a match with " + p.name + " — see Matches." : "Liked " + p.name + ".");
      renderHome(); renderMatches();
    });
    $("block-btn").addEventListener("click", function () {
      if (confirm("Block " + p.name + "? You will not see each other again.")) {
        state.blocked[p.id] = true; saveAll(); toast(p.name + " blocked."); renderHome();
      }
    });
    $("report-btn").addEventListener("click", function () {
      var reason = prompt("Report " + p.name + " — why? (spam, harassment, fake profile, other)");
      if (reason) { toast("Report saved. Thank you for keeping Chance safe."); }
    });
  }


  var selectedDiscoverSection = "all";
  function renderDiscover() {
    var section = (D.discoverSections || []).find(function (x) { return x.id === selectedDiscoverSection; }) || { interests: [] };
    var secBox = $("discover-sections");
    if (secBox) {
      secBox.innerHTML = (D.discoverSections || []).map(function (x) {
        return '<button class="date-chip' + (x.id === selectedDiscoverSection ? " selected" : "") + '" data-discover-section="' + x.id + '" style="min-width:auto;padding:10px 16px;font-size:14px;font-weight:700">' + esc(x.label) + "</button>";
      }).join("");
      secBox.querySelectorAll("[data-discover-section]").forEach(function (b) {
        b.addEventListener("click", function () { selectedDiscoverSection = b.dataset.discoverSection; renderDiscover(); });
      });
    }
    var list = feedProfiles().filter(function (p) { return !state.blocked[p.id]; })
      .filter(function (p) { return !section.interests.length || p.interests.some(function (i) { return section.interests.indexOf(i) >= 0; }); });
    var box = $("discover-list");
    if (!lookingForPeople().length) {
      box.innerHTML = '<div class="card empty">Choose who you are looking for in Settings first.</div>';
      return;
    }
    box.innerHTML = list.length ? list.map(function (p) {
      return '<div class="group-card"><div class="group-avatar" style="background:' + esc(p.color) + '">' +
        esc(initial(p.name)) + '</div><div class="row-main"><div class="row-title">' +
        esc(p.name) + ", " + p.age + (p.verified ? ' <span class="verified-badge">✓ Verified</span>' : "") + '</div><div class="row-sub">' + esc(p.area) + " · " + esc(p.distance) +
        "<br>" + esc(p.interests.join(" · ")) + "<br>" + esc(p.promptA) + "</div></div>" +
        '<button class="mini-btn" data-discover-like="' + p.id + '">♡ Like</button></div>';
    }).join("") : '<div class="card empty">No people in this section right now. Try All.</div>';
    box.querySelectorAll("[data-discover-like]").forEach(function (b) {
      b.addEventListener("click", function () {
        var prof = D.profiles.find(function (x) { return x.id === b.dataset.discoverLike; });
        state.seen[prof.id] = "like"; saveAll();
        var isMatch = D.matches.some(function (m) { return m.profileId === prof.id; });
        toast(isMatch ? "It's a match with " + prof.name + " — see Matches." : "Liked " + prof.name + ".");
        renderHome(); renderMatches();
      });
    });
  }

  /* ---------- Groups ---------- */
  var selectedDateOffset = null; // null = all dates
  function allGroups() { return state.myGroups.concat(D.groups); }
  function groupJoined(g) { return g.joined || g.admin || !!state.joined[g.id]; }
  function dateForOffset(offset) {
    var d = new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate() + offset); return d;
  }
  function offsetForDateStr(str) {
    if (!str) { return 0; }
    var parts = str.split("-").map(Number);
    var d = new Date(parts[0], parts[1] - 1, parts[2]);
    var today = new Date(); today.setHours(0,0,0,0);
    return Math.round((d - today) / 86400000);
  }
  function dateLabel(offset) {
    if (offset === 0) { return "Today"; }
    if (offset === 1) { return "Tomorrow"; }
    return dateForOffset(offset).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  }
  function durationLabel(days) {
    if (!days) { return "No end date"; }
    if (days === 1) { return "For 1 day"; }
    if (days === 7) { return "For 1 week"; }
    if (days === 30) { return "For 1 month"; }
    return "For " + days + " days";
  }
  function renderDatePanel() {
    var html = '<button class="date-chip' + (selectedDateOffset === null ? " selected" : "") +
      '" data-date-offset="all"><span>All</span><strong>Dates</strong></button>';
    for (var i = 0; i < 14; i++) {
      var d = dateForOffset(i);
      html += '<button class="date-chip' + (selectedDateOffset === i ? " selected" : "") +
        '" data-date-offset="' + i + '"><span>' +
        (i === 0 ? "Today" : i === 1 ? "Tomorrow" : d.toLocaleDateString(undefined, { weekday: "short" })) +
        "</span><strong>" + d.getDate() + "</strong><span>" +
        d.toLocaleDateString(undefined, { month: "short" }) + "</span></button>";
    }
    $("date-panel").innerHTML = html;
    $("date-panel-mine").innerHTML = html;
    document.querySelectorAll("[data-date-offset]").forEach(function (b) {
      b.addEventListener("click", function () {
        selectedDateOffset = b.dataset.dateOffset === "all" ? null : Number(b.dataset.dateOffset);
        renderGroups();
      });
    });
  }
  function groupCard(g) {
    var joined = groupJoined(g);
    var requested = !!state.requested[g.id];
    var btn = joined
      ? '<button class="mini-btn done" data-open-group="' + g.id + '">Open chat</button>'
      : requested
        ? '<button class="mini-btn request" disabled>Requested</button>'
        : g.visibility === "private"
          ? '<button class="mini-btn request" data-join-group="' + g.id + '">Request</button>'
          : '<button class="mini-btn" data-join-group="' + g.id + '">Join</button>';
    var when = dateLabel(g.dateOffset || 0) + (g.time ? " · " + g.time : "") +
      " · " + durationLabel(g.durationDays);
    return '<div class="group-card" data-group-card="' + g.id + '" style="cursor:pointer" title="Open group"><div class="group-avatar">' + esc(initial(g.name)) + "</div>" +
      '<div class="row-main"><div class="row-title">' + esc(g.name) +
      ' <span class="pill">' + (g.visibility === "private" ? "Private" : "Open") + "</span>" +
      (g.admin ? ' <span class="pill admin-pill">You are admin</span>' : "") +
      (joined && g.unread ? ' <span class="badge">' + g.unread + "</span>" : "") + "</div>" +
      '<div class="row-sub">' + esc(g.purpose) + "<br>" + esc(when) + "<br>" +
      esc(g.area || "Warsaw area") + (g.distance ? " · " + esc(g.distance) : "") +
      " · " + g.members + " members</div></div>" + btn + "</div>";
  }
  function renderGroups() {
    renderDatePanel();
    var query = ($("group-search").value || "").trim().toLowerCase();
    var groups = allGroups().filter(function (g) {
      return selectedDateOffset === null || (g.dateOffset || 0) === selectedDateOffset;
    });
    var myInterests = profile ? profile.interests : [];
    var mine = groups.filter(groupJoined);
    var explore = groups.filter(function (g) { return !groupJoined(g); }).filter(function (g) {
      return !query || (g.name + " " + g.purpose + " " + (g.interests || []).join(" ")).toLowerCase().indexOf(query) >= 0;
    });
    var forYou = explore.filter(function (g) {
      return (g.interests || []).some(function (i) { return myInterests.indexOf(i) >= 0; });
    });
    var other = explore.filter(function (g) { return forYou.indexOf(g) < 0; });
    var dayText = selectedDateOffset === null ? "" : " · " + dateLabel(selectedDateOffset);
    var html = '<div class="section-title">For your interests' + dayText + "</div>";
    html += forYou.length ? forYou.map(groupCard).join("")
      : '<div class="card empty">No interest groups for this date.</div>';
    html += '<div class="section-title">Other groups</div>';
    html += other.length ? other.map(groupCard).join("")
      : '<div class="card empty">No other groups for this date.</div>';
    $("groups-list").innerHTML = html;
    var pendingReqs = (D.joinRequests || []).filter(function (r) { return !state.adminDecisions[r.id]; });
    var reqHtml = pendingReqs.length
      ? '<div class="section-title">Join requests — you are admin (' + pendingReqs.length + ")</div>" +
        pendingReqs.map(function (r) {
          return '<div class="group-card"><div class="group-avatar">' + esc(initial(r.name)) + "</div>" +
            '<div class="row-main"><div class="row-title">' + esc(r.name) + ", " + r.age +
            (r.verified ? ' <span class="verified-badge">✓ Verified</span>' : "") + "</div>" +
            '<div class="row-sub">Wants to join ' + esc(r.groupName) + "<br>“" + esc(r.note) + "”</div></div>" +
            '<button class="mini-btn" data-approve-req="' + r.id + '">Approve</button>' +
            '<button class="mini-btn request" data-decline-req="' + r.id + '">Decline</button></div>';
        }).join("")
      : "";
    $("my-groups-list").innerHTML = reqHtml + '<div class="section-title">My groups' + dayText + "</div>" +
      (mine.length ? mine.map(groupCard).join("")
        : '<div class="card empty">No joined groups for this date. Explore groups and join one.</div>');
    document.querySelectorAll("[data-approve-req]").forEach(function (b) {
      b.addEventListener("click", function (e) {
        e.stopPropagation();
        state.adminDecisions[b.dataset.approveReq] = "approved"; saveAll();
        toast("Approved — they can now enter the group chat."); renderGroups();
      });
    });
    document.querySelectorAll("[data-decline-req]").forEach(function (b) {
      b.addEventListener("click", function (e) {
        e.stopPropagation();
        state.adminDecisions[b.dataset.declineReq] = "declined"; saveAll();
        toast("Declined. They will not see the group chat."); renderGroups();
      });
    });
    document.querySelectorAll("[data-join-group]").forEach(function (b) {
      b.addEventListener("click", function (e) {
        e.stopPropagation();
        var g = allGroups().find(function (x) { return x.id === b.dataset.joinGroup; });
        if (g.visibility === "private") {
          state.requested[g.id] = true; toast("Request sent to the group admin.");
        } else {
          state.joined[g.id] = true; toast("You joined " + g.name + ".");
        }
        saveAll(); renderGroups();
      });
    });
    document.querySelectorAll("[data-open-group]").forEach(function (b) {
      b.addEventListener("click", function () {
        var g = allGroups().find(function (x) { return x.id === b.dataset.openGroup; });
        openChat({ type: "group", id: g.id, title: g.name,
          subtitle: g.members + " members · " + dateLabel(g.dateOffset || 0) + (g.time ? " " + g.time : ""),
          color: "#A8B8A0", backPage: "page-groups" });
      });
    });
    document.querySelectorAll("[data-group-card]").forEach(function (card) {
      card.addEventListener("click", function () {
        var g = allGroups().find(function (x) { return x.id === card.dataset.groupCard; });
        if (!g) { return; }
        if (groupJoined(g)) {
          openChat({ type: "group", id: g.id, title: g.name,
            subtitle: g.members + " members · " + dateLabel(g.dateOffset || 0) + (g.time ? " " + g.time : ""),
            color: "#A8B8A0", backPage: "page-groups" });
        } else if (g.visibility === "private") {
          toast(state.requested[g.id] ? "Request sent — admin must approve you first." : "Private group — tap Request, admin must approve you.");
        } else {
          state.joined[g.id] = true; saveAll(); toast("You joined " + g.name + ".");
          openChat({ type: "group", id: g.id, title: g.name,
            subtitle: g.members + " members · " + dateLabel(g.dateOffset || 0) + (g.time ? " " + g.time : ""),
            color: "#A8B8A0", backPage: "page-groups" });
        }
      });
    });
  }
  $("group-search").addEventListener("input", renderGroups);
  /* Create group: admin chooses name, private/open, date and duration. */
  var cgVisibility = "", cgDuration = null;
  function cgChips(id, set) {
    document.querySelectorAll("#" + id + " .chip").forEach(function (b) {
      b.addEventListener("click", function () {
        document.querySelectorAll("#" + id + " .chip").forEach(function (x) { x.classList.remove("selected"); });
        b.classList.add("selected"); set(b.dataset.value);
      });
    });
  }
  cgChips("cg-visibility", function (v) { cgVisibility = v; });
  cgChips("cg-duration", function (v) { cgDuration = Number(v); });
  $("create-group-btn").addEventListener("click", function () {
    var form = $("create-group-form");
    form.hidden = !form.hidden;
    if (!form.hidden && !$("cg-date").value) {
      $("cg-date").value = dateForOffset(0).toISOString().slice(0, 10);
    }
  });
  $("cg-cancel").addEventListener("click", function () { $("create-group-form").hidden = true; });
  $("cg-save").addEventListener("click", function () {
    var name = $("cg-name").value.trim();
    var purpose = $("cg-purpose").value.trim();
    var err = $("cg-error");
    if (!name) { err.textContent = "Please write a group name."; return; }
    if (!cgVisibility) { err.textContent = "Please choose Private or Open."; return; }
    if (!$("cg-date").value) { err.textContent = "Please choose the event date."; return; }
    if (cgDuration === null) { err.textContent = "Please choose how long the group is for."; return; }
    err.textContent = "";
    var g = {
      id: "g-mine-" + Date.now(), name: name,
      purpose: purpose || "Group plan", area: profile && profile.location ? profile.location : "Warsaw area",
      distance: "", members: 1, visibility: cgVisibility, interests: [],
      joined: true, admin: true, unread: 0,
      dateOffset: offsetForDateStr($("cg-date").value),
      time: $("cg-time").value || "", durationDays: cgDuration
    };
    state.myGroups.unshift(g);
    selectedDateOffset = g.dateOffset;
    saveAll();
    $("create-group-form").hidden = true;
    $("cg-name").value = ""; $("cg-purpose").value = "";
    toast("Group created. You are the admin.");
    currentSub["page-groups"] = "groups-mine";
    renderSubPanel("page-groups");
    renderGroups();
  });

  /* ---------- Matches + chat ---------- */
  function matchMessages(m) {
    return state.matchMessages[m.id] || m.messages;
  }
  function renderMatches() {
    var box = $("matches-list");
    if (!D.matches.length) {
      box.innerHTML = '<div class="card empty">No matches yet. Like someone on Home.</div>';
      return;
    }
    var activeMatches = D.matches.filter(function (m) { return !state.archived[m.id]; });
    var archivedMatches = D.matches.filter(function (m) { return state.archived[m.id]; });
    $("archive-list").innerHTML = archivedMatches.length ? archivedMatches.map(function (m) {
      return '<div class="group-card"><div class="group-avatar" style="background:' + esc(m.color) + '">' +
        esc(initial(m.name)) + '</div><div class="row-main"><div class="row-title">' + esc(m.name) +
        '</div><div class="row-sub">Archived chat</div></div>' +
        '<button class="mini-btn" data-unarchive="' + m.id + '">Bring back</button></div>';
    }).join("") : '<div class="card empty">No archived chats.</div>';
    document.querySelectorAll("[data-unarchive]").forEach(function (b) {
      b.addEventListener("click", function () {
        delete state.archived[b.dataset.unarchive]; saveAll(); toast("Chat brought back."); renderMatches();
      });
    });
    if (!activeMatches.length) {
      box.innerHTML = '<div class="card empty">No matches here. Archived chats are in Archive.</div>';
      return;
    }
    box.innerHTML = activeMatches.map(function (m) {
      var msgs = matchMessages(m);
      var lastMsg = msgs.length ? msgs[msgs.length - 1] : null;
      var last = lastMsg ? (lastMsg.type === "voice" ? "🎙 Voice message · " + fmtDur(lastMsg.duration || 0) : lastMsg.text) : m.preview;
      return '<button class="match-row" data-match="' + m.id + '">' +
        '<span class="match-avatar" style="background:' + esc(m.color) + '">' + esc(initial(m.name)) + "</span>" +
        '<span class="row-main"><span class="row-title">' + esc(m.name) + "</span><br>" +
        '<span class="row-sub">' + esc(last) + "</span></span>" +
        (m.unread ? '<span class="badge">' + m.unread + "</span>" : "") +
        '<span class="row-sub">' + esc(m.time) + "</span>" +
        '<span class="archive-btn" data-archive="' + m.id + '" title="Archive chat">Archive</span></button>';
    }).join("");
    document.querySelectorAll("[data-match]").forEach(function (b) {
      b.addEventListener("click", function () {
        var m = D.matches.find(function (x) { return x.id === b.dataset.match; });
        m.unread = 0;
        openChat({ type: "match", id: m.id, title: m.name,
          subtitle: "You matched — chat here", color: m.color, backPage: "page-matches" });
        renderMatches();
      });
    });
    document.querySelectorAll("[data-archive]").forEach(function (b) {
      b.addEventListener("click", function (e) {
        e.stopPropagation();
        state.archived[b.dataset.archive] = true; saveAll();
        toast("Chat archived."); renderMatches();
      });
    });
  }
  function chatMessages() {
    if (chatContext.type === "match") {
      var m = D.matches.find(function (x) { return x.id === chatContext.id; });
      return matchMessages(m);
    }
    return state.groupMessages[chatContext.id] || D.groupChats[chatContext.id] || [];
  }
  function fmtDur(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    return Math.floor(sec / 60) + ":" + ("0" + (sec % 60)).slice(-2);
  }
  function voiceBars() {
    var heights = [10,18,12,24,14,20,9,16,22,11,18,13,21,10,15,19];
    return '<span class="voice-bars">' + heights.map(function (h) {
      return '<i style="height:' + h + 'px"></i>';
    }).join("") + "</span>";
  }
  function renderChat() {
    var msgs = chatMessages();
    $("chat-messages").innerHTML = msgs.length ? msgs.map(function (msg, idx) {
      var mine = msg.from === "me";
      var sender = (!mine && chatContext.type === "group")
        ? '<span class="sender">' + esc(msg.from) + "</span>" : "";
      if (msg.type === "voice") {
        return '<div class="bubble voice' + (mine ? " me" : "") + '">' + sender +
          '<div class="voice-row"><button class="voice-play" data-voice="' + idx +
          '" aria-label="Play voice message">▶</button>' + voiceBars() + "</div>" +
          '<div class="voice-meta"><span>' + fmtDur(msg.duration) + "</span>" +
          (msg.example ? "<span>Example voice message</span>" : "") +
          '<button class="voice-speed" data-speed="' + idx + '">1x</button></div></div>';
      }
      return '<div class="bubble' + (mine ? " me" : "") + '">' + sender + esc(msg.text) + "</div>";
    }).join("") : '<div class="empty">Say hello.</div>';
    document.querySelectorAll("[data-voice]").forEach(function (b) {
      b.addEventListener("click", function () { playVoice(parseInt(b.dataset.voice, 10), b); });
    });
    document.querySelectorAll("[data-speed]").forEach(function (b) {
      b.addEventListener("click", function () {
        var speeds = [1, 1.5, 2];
        var cur = parseFloat(b.textContent) || 1;
        var next = speeds[(speeds.indexOf(cur) + 1) % speeds.length];
        b.textContent = next + "x";
        if (currentAudio) { currentAudio.playbackRate = next; }
      });
    });
    var box = $("chat-messages");
    box.scrollTop = box.scrollHeight;
  }
  var currentAudio = null, currentBtn = null, exampleCtx = null;
  function stopPlayback() {
    if (currentAudio) { currentAudio.pause(); currentAudio = null; }
    if (currentBtn) { currentBtn.textContent = "▶"; currentBtn = null; }
  }
  function fillBars(btn, ratio) {
    var bars = btn.closest(".bubble").querySelectorAll(".voice-bars i");
    var filled = Math.round(bars.length * Math.min(1, Math.max(0, ratio)));
    bars.forEach(function (bar, i) { bar.classList.toggle("filled", i < filled); });
  }
  function playVoice(idx, btn) {
    var msg = chatMessages()[idx];
    if (!msg) { return; }
    if (currentBtn === btn && currentAudio && !currentAudio.paused) {
      currentAudio.pause(); btn.textContent = "▶"; return;
    }
    stopPlayback();
    if (msg.audio) {
      currentAudio = new Audio(msg.audio); currentBtn = btn;
      var speedBtn = btn.closest(".bubble").querySelector(".voice-speed");
      currentAudio.playbackRate = speedBtn ? (parseFloat(speedBtn.textContent) || 1) : 1;
      btn.textContent = "❚❚";
      currentAudio.addEventListener("timeupdate", function () {
        if (currentAudio && currentAudio.duration) {
          fillBars(btn, currentAudio.currentTime / currentAudio.duration);
        }
      });
      currentAudio.addEventListener("ended", function () {
        fillBars(btn, 1); stopPlayback();
      });
      currentAudio.play().catch(function () {
        stopPlayback(); toast("Could not play this voice message here.");
      });
      return;
    }
    // Example bubble: honest short sample tone, not a real person's voice.
    try {
      exampleCtx = exampleCtx || new (window.AudioContext || window.webkitAudioContext)();
      var osc = exampleCtx.createOscillator(), gain = exampleCtx.createGain();
      osc.frequency.value = 520; gain.gain.value = 0.06;
      osc.connect(gain); gain.connect(exampleCtx.destination);
      btn.textContent = "❚❚"; currentBtn = btn;
      var start = Date.now();
      var tick = setInterval(function () {
        var r = (Date.now() - start) / 1800;
        fillBars(btn, r);
        if (r >= 1) { clearInterval(tick); btn.textContent = "▶"; currentBtn = null; }
      }, 90);
      osc.start(); osc.stop(exampleCtx.currentTime + 1.8);
      toast("Example voice message — record your own with the mic.");
    } catch (e) {
      toast("Example voice message. Record your own with the mic button.");
    }
  }
  function openChat(ctx) {
    chatContext = ctx;
    $("chat-title").textContent = ctx.title;
    $("chat-subtitle").textContent = ctx.subtitle;
    var av = $("chat-avatar");
    av.textContent = initial(ctx.title); av.style.background = ctx.color;
    var cp = $("chat-profile"); if (cp) { cp.hidden = true; cp.innerHTML = ""; }
    showPage("page-chat"); renderChat();
  }
  $("chat-back").addEventListener("click", function () {
    showPage(chatContext ? chatContext.backPage : "page-matches");
  });
  function toggleChatProfile() {
    var box = $("chat-profile"); if (!box || !chatContext) { return; }
    if (!box.hidden) { box.hidden = true; box.innerHTML = ""; return; }
    if (chatContext.type === "match") {
      var m = D.matches.find(function (x) { return x.id === chatContext.id; });
      var prof = m ? D.profiles.find(function (x) { return x.id === m.profileId; }) : null;
      if (!prof) { return; }
      box.innerHTML =
        '<div class="profile-card" style="margin-bottom:16px">' +
        '<div class="profile-avatar" style="background:' + esc(prof.color) + '">' + esc(initial(prof.name)) + "</div>" +
        '<div class="profile-name">' + esc(prof.name) + ", " + prof.age +
        (prof.verified ? ' <span class="verified-badge">✓ Verified photo</span>' : "") + "</div>" +
        '<div class="profile-meta">' + esc(prof.area) + " · " + esc(prof.distance) + "</div>" +
        "<div>" + esc(prof.studiesWork) + "</div>" +
        '<div class="tag-row">' + prof.interests.map(function (i) { return '<span class="tag">' + esc(i) + "</span>"; }).join("") + "</div>" +
        '<div class="small-note">What I\'m looking for: ' + esc(prof.lookingFor) + "</div>" +
        '<div class="prompt-box"><div class="prompt-q">' + esc(prof.promptQ) + "</div><div>" + esc(prof.promptA) + "</div></div>" +
        '<button class="btn btn-ghost" id="chat-profile-close">Close profile</button>' +
        '<div class="safety-row"><button id="chat-profile-block">Block</button><button id="chat-profile-report">Report</button></div></div>';
    } else {
      var g = allGroups().find(function (x) { return x.id === chatContext.id; });
      if (!g) { return; }
      box.innerHTML =
        '<div class="profile-card" style="margin-bottom:16px">' +
        '<div class="profile-avatar" style="background:var(--sage)">' + esc(initial(g.name)) + "</div>" +
        '<div class="profile-name">' + esc(g.name) + "</div>" +
        '<div class="profile-meta">' + esc(g.area || "") + " · " + (g.members || 1) + " members · " + (g.visibility === "private" ? "Private" : "Open") + "</div>" +
        "<p>" + esc(g.purpose || "") + "</p>" +
        '<button class="btn btn-ghost" id="chat-profile-close">Close</button></div>';
    }
    box.hidden = false;
    var close = $("chat-profile-close");
    if (close) { close.addEventListener("click", toggleChatProfile); }
    var blk = $("chat-profile-block");
    if (blk) { blk.addEventListener("click", function () { toast("Block option — confirm in real app."); }); }
    var rep = $("chat-profile-report");
    if (rep) { rep.addEventListener("click", function () { toast("Report option — tell us why in real app."); }); }
  }
  $("chat-avatar").addEventListener("click", toggleChatProfile);
  $("chat-title-wrap").addEventListener("click", toggleChatProfile);
  function sendMessage() {
    var input = $("chat-input");
    var text = input.value.trim();
    if (!text || !chatContext) { return; }
    var msgs = chatMessages().slice();
    msgs.push({ from: "me", text: text });
    if (chatContext.type === "match") { state.matchMessages[chatContext.id] = msgs; }
    else { state.groupMessages[chatContext.id] = msgs; }
    saveAll(); input.value = ""; renderChat();
  }
  $("chat-send").addEventListener("click", sendMessage);
  $("chat-input").addEventListener("keydown", function (e) {
    if (e.key === "Enter") { sendMessage(); }
  });


  /* ---------- voice recording (local only) ---------- */
  var recorder = null, recStream = null, recChunks = [], recStart = 0, recTimer = null, recSending = false;
  function stopRecTracks() {
    if (recStream) { recStream.getTracks().forEach(function (t) { t.stop(); }); recStream = null; }
    if (recTimer) { clearInterval(recTimer); recTimer = null; }
    $("recording-bar").hidden = true;
    recorder = null;
  }
  function finishRecording(send) {
    if (!recorder) { stopRecTracks(); return; }
    recSending = send;
    if (recorder.state !== "inactive") { recorder.stop(); }
    else { stopRecTracks(); }
  }
  $("chat-mic").addEventListener("click", function () {
    if (settings.voiceMessages === false) {
      toast("Voice messages are off. Turn them on in Settings."); return;
    }
    if (!chatContext) { return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === "undefined") {
      toast("Voice recording is not available in this browser. You can still write a message.");
      return;
    }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      recStream = stream; recChunks = []; recSending = false;
      recorder = new MediaRecorder(stream);
      recorder.addEventListener("dataavailable", function (e) {
        if (e.data && e.data.size) { recChunks.push(e.data); }
      });
      recorder.addEventListener("stop", function () {
        var duration = Math.max(1, Math.round((Date.now() - recStart) / 1000));
        var blob = new Blob(recChunks, { type: recorder.mimeType || "audio/webm" });
        var shouldSend = recSending;
        stopRecTracks();
        if (!shouldSend || !blob.size) { return; }
        var reader = new FileReader();
        reader.onload = function () {
          var msgs = chatMessages().slice();
          msgs.push({ from: "me", type: "voice", duration: duration, audio: reader.result });
          if (chatContext.type === "match") { state.matchMessages[chatContext.id] = msgs; }
          else { state.groupMessages[chatContext.id] = msgs; }
          saveAll(); renderChat(); renderMatches();
          toast("Voice message sent (saved on this device for now).");
        };
        reader.readAsDataURL(blob);
      });
      recStart = Date.now();
      $("recording-bar").hidden = false;
      $("rec-timer").textContent = "0:00";
      $("rec-note").textContent = "Recording… tap Send voice when done.";
      recorder.start();
      recTimer = setInterval(function () {
        var sec = Math.floor((Date.now() - recStart) / 1000);
        $("rec-timer").textContent = fmtDur(sec);
        if (sec >= 110 && sec < 120) { $("rec-note").textContent = "Almost 2:00 — finishing soon."; }
        if (sec >= 120) { finishRecording(true); }
      }, 250);
    }).catch(function () {
      toast("Microphone permission was not given, so no voice message was recorded.");
    });
  });
  $("rec-cancel").addEventListener("click", function () {
    finishRecording(false); toast("Voice message cancelled.");
  });
  $("rec-send").addEventListener("click", function () { finishRecording(true); });

  /* ---------- Settings ---------- */
  function renderSettingsLooking() {
    var box = $("s-looking-people");
    if (!box) { return; }
    var current = lookingForPeople().slice();
    chipGroup(box, D.lookingForPeople, true, function (arr) {
      if (!arr.length) {
        toast("Choose at least one: Men, Women or Others.");
        renderSettingsLooking(); return;
      }
      if (profile) {
        profile.lookingForPeople = arr.slice();
        draft.lookingForPeople = arr.slice();
        saveAll(); applyAvatar(); renderHome();
        toast("Feed updated: showing " + arr.join(", ") + " only.");
      } else {
        draft.lookingForPeople = arr.slice();
      }
    }, current);
  }
  function syncChips(containerId, selected) {
    document.querySelectorAll("#" + containerId + " .chip").forEach(function (c) {
      c.classList.toggle("selected", selected.indexOf(c.dataset.value) >= 0);
    });
  }
  function prefillProfileForm() {
    if (!profile) { return; }
    draft.gender = profile.gender || "";
    draft.interests.length = 0;
    (profile.interests || []).forEach(function (i) { draft.interests.push(i); });
    draft.lookingFor = profile.lookingFor || "";
    draft.lookingForPeople = (profile.lookingForPeople || []).slice();
    draft.photo = profile.photo || "";
    draft.useInitials = !!profile.useInitials;
    $("p-name").value = profile.name || "";
    $("p-age").value = profile.age || "";
    $("p-location").value = profile.location || "";
    $("p-bio").value = profile.bio || "";
    $("p-studies").value = profile.studiesWork || "";
    if (profile.language) { langSel.value = profile.language; }
    syncChips("p-gender", draft.gender ? [draft.gender] : []);
    syncChips("p-looking", draft.lookingFor ? [draft.lookingFor] : []);
    // Rebuild multi chip groups so selected state matches the draft arrays.
    chipGroup($("p-looking-people"), D.lookingForPeople, true, null, draft.lookingForPeople);
    document.querySelectorAll("#p-interests .chip").forEach(function (c) {
      c.classList.toggle("selected", draft.interests.indexOf(c.dataset.value) >= 0);
    });
    var prev = $("p-photo-preview");
    if (draft.photo) {
      prev.textContent = ""; prev.style.backgroundImage = "url(" + draft.photo + ")";
      $("p-photo-caption").textContent = "Your photo";
    } else {
      prev.style.backgroundImage = "none"; prev.textContent = initial(profile.name);
      $("p-photo-caption").textContent = draft.useInitials ? "Using initials" : "No photo yet";
    }
    updateReview();
  }
  $("s-edit").addEventListener("click", function () {
    prefillProfileForm(); showScreen("screen-profile");
  });
  sLang.addEventListener("change", function () {
    settings.language = sLang.value; langSel.value = sLang.value; saveAll(); applyLanguage(); toast("Language: " + sLang.value);
    toast("Language saved. Full translation comes later.");
  });
    function renderVerify() {
    var el = $("verify-status"); if (!el) { return; }
    if (profile && profile.verified) {
      el.textContent = "✓ Verified — your profile shows the Verified photo badge, so people can trust your pictures belong to you.";
    } else if (profile && profile.verificationStatus === "pending") {
      el.textContent = "Selfie received — checking it against your profile photos…";
    }
  }
  var verifyStream = null;
  function stopVerifyCamera() {
    if (verifyStream) { verifyStream.getTracks().forEach(function (t) { t.stop(); }); verifyStream = null; }
    var box = $("verify-camera"); if (box) { box.hidden = true; }
  }
  var verifyStart = $("verify-start");
  if (verifyStart) {
    verifyStart.addEventListener("click", function () {
      if (!profile) { toast("Create your profile first, then verify."); return; }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        toast("Live camera is not available on this device/browser."); return;
      }
      navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false })
        .then(function (stream) {
          verifyStream = stream;
          $("verify-camera").hidden = false;
          $("verify-video").srcObject = stream;
        })
        .catch(function () { toast("Camera permission denied. Allow camera to verify."); });
    });
  }
  var verifyCancel = $("verify-cancel");
  if (verifyCancel) { verifyCancel.addEventListener("click", stopVerifyCamera); }
  var verifyCapture = $("verify-capture");
  if (verifyCapture) {
    verifyCapture.addEventListener("click", function () {
      var video = $("verify-video");
      if (!video || !video.videoWidth) { toast("Camera is still starting — wait a second."); return; }
      var canvas = document.createElement("canvas");
      canvas.width = video.videoWidth; canvas.height = video.videoHeight;
      canvas.getContext("2d").drawImage(video, 0, 0);
      // Live frame captured in-app (no gallery). Real app sends this frame
      // to the server face check, then deletes it; it is never shown publicly.
      stopVerifyCamera();
      profile.verificationStatus = "pending"; saveAll(); renderVerify();
      setTimeout(function () {
        profile.verified = true; profile.verificationStatus = "verified"; saveAll(); renderVerify();
        toast("✓ Verified photo — badge added to your profile."); renderHome();
      }, 1600);
    });
  }
  renderVerify();
$("s-dark").addEventListener("click", function () {
    settings.darkMode = !settings.darkMode; saveAll(); applyTheme();
  });
  $("s-voice").addEventListener("click", function () {
    settings.voiceMessages = settings.voiceMessages === false ? true : false;
    saveAll(); applyTheme();
    toast(settings.voiceMessages ? "Voice messages on." : "Voice messages off. Mic button is disabled in chats.");
  });
  var snoozeChoice = "";
  document.querySelectorAll("#s-snooze-chips .chip").forEach(function (c) {
    c.addEventListener("click", function () {
      document.querySelectorAll("#s-snooze-chips .chip").forEach(function (x) {
        x.classList.remove("selected");
      });
      c.classList.add("selected"); snoozeChoice = c.dataset.value;
    });
  });
  $("s-snooze").addEventListener("click", function () {
    if (!snoozeChoice) { toast("Choose how long first."); return; }
    state.snooze = snoozeChoice; saveAll();
    $("snoozed-text").textContent = "Your profile is hidden for " + snoozeChoice +
      ". Your matches and groups are safe. Come back any time.";
    showScreen("screen-snoozed");
  });
  $("wake-btn").addEventListener("click", function () {
    state.snooze = ""; saveAll(); enterApp(); toast("Welcome back.");
  });
  $("s-logout").addEventListener("click", function () { showScreen("screen-welcome"); });
  $("s-delete").addEventListener("click", function () {
    if (!confirm("Delete your account? This removes your profile from this device.")) { return; }
    if (!confirm("Are you sure? This cannot be undone here.")) { return; }
    profile = null;
    state = { seen: {}, joined: {}, requested: {}, blocked: {},
      matchMessages: {}, groupMessages: {}, snooze: "", myGroups: [], archived: {} };
    saveAll(); applyAvatar(); showScreen("screen-welcome");
    toast("Account deleted on this device.");
  });

  /* ---------- start ---------- */
  applyTheme();
  if (state.snooze) {
    $("snoozed-text").textContent = "Your profile is hidden for " + state.snooze +
      ". Your matches and groups are safe. Come back any time.";
    showScreen("screen-snoozed");
  }
})();
