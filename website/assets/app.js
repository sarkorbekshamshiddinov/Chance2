/* chance. public website logic */
(function () {
  "use strict";
  var LANGS = ["en", "pl", "uz", "ru", "uk"];
  var dict = window.CHANCE_I18N || {};
  var lang = "en";
  try {
    var saved = localStorage.getItem("chance-website-lang");
    if (saved && LANGS.indexOf(saved) > -1) lang = saved;
    else {
      var nav = (navigator.language || "en").slice(0, 2).toLowerCase();
      if (LANGS.indexOf(nav) > -1) lang = nav;
    }
  } catch (e) { /* storage unavailable */ }

  function t(key) {
    return (dict[lang] && dict[lang][key]) || (dict.en && dict.en[key]) || key;
  }
  function applyLang(next) {
    lang = LANGS.indexOf(next) > -1 ? next : "en";
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-i18n]").forEach(function (el) {
      el.textContent = t(el.getAttribute("data-i18n"));
    });
    var sel = document.getElementById("langSelect");
    if (sel) sel.value = lang;
    try { localStorage.setItem("chance-website-lang", lang); } catch (e) {}
  }
  var sel = document.getElementById("langSelect");
  if (sel) sel.addEventListener("change", function () { applyLang(sel.value); });
  applyLang(lang);

  /* mobile menu */
  var menuBtn = document.getElementById("menuBtn");
  var navLinks = document.getElementById("navLinks");
  if (menuBtn && navLinks) {
    menuBtn.addEventListener("click", function () {
      var open = navLinks.classList.toggle("open");
      menuBtn.setAttribute("aria-expanded", String(open));
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && navLinks.classList.contains("open")) {
        navLinks.classList.remove("open"); menuBtn.setAttribute("aria-expanded", "false"); menuBtn.focus();
      }
    });
    navLinks.addEventListener("click", function (e) {
      if (e.target.tagName === "A") {
        navLinks.classList.remove("open");
        menuBtn.setAttribute("aria-expanded", "false");
      }
    });
  }

  /* reveal on scroll */
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var items = document.querySelectorAll(".reveal");
  if (reduced || !("IntersectionObserver" in window)) {
    items.forEach(function (el) { el.classList.add("in"); });
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); }
      });
    }, { threshold: 0.12 });
    items.forEach(function (el) { io.observe(el); });
  }

  /* waitlist */
  var SUPABASE_URL = "https://denkrcmpwsleqvxkqoog.supabase.co";
  var SUPABASE_KEY = "sb_publishable_ZEkjRRrTvWLKOlVNOfDHlA_PfHOL8nh"; /* publishable key, public by design */
  var form = document.getElementById("waitlistForm");
  var msg = document.getElementById("formMsg");
  var submit = document.getElementById("wlSubmit");
  function show(text, kind) {
    msg.textContent = text;
    msg.className = "form-msg" + (kind ? " " + kind : "");
  }
  if (form) form.addEventListener("submit", function (e) {
    e.preventDefault();
    var email = document.getElementById("wlEmail").value.trim().toLowerCase();
    var city = document.getElementById("wlCity").value.trim() || "Warsaw";
    var interestEl = form.querySelector("input[name=interest]:checked");
    var age = document.getElementById("wlAge").checked;
    var consent = document.getElementById("wlConsent").checked;
    var hp = document.getElementById("wlHp").value;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { show(t("msg_email"), "error"); document.getElementById("wlEmail").focus(); return; }
    if (!age) { show(t("msg_age"), "error"); document.getElementById("wlAge").focus(); return; }
    if (!consent) { show(t("msg_consent"), "error"); document.getElementById("wlConsent").focus(); return; }
    if (hp) { show(t("msg_ok"), "ok"); return; } /* honeypot: silently drop bots */
    submit.disabled = true;
    show(t("msg_sending"), "");
    var ctrl = ("AbortController" in window) ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 12000) : null;
    fetch(SUPABASE_URL + "/rest/v1/rpc/join_waitlist", {
      signal: ctrl ? ctrl.signal : undefined,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": SUPABASE_KEY,
        "Authorization": "Bearer " + SUPABASE_KEY
      },
      body: JSON.stringify({
        p_email: email,
        p_city: city.slice(0, 80),
        p_interest: interestEl ? interestEl.value : null,
        p_locale: lang
      })
    }).then(function (res) {
      if (res.status === 404) { show(t("msg_closed"), "error"); return null; }
      if (!res.ok) throw new Error("http " + res.status);
      return res.json();
    }).then(function (data) {
      if (data === null) return;
      if (data === "duplicate") show(t("msg_dup"), "ok");
      else { show(t("msg_ok"), "ok"); form.reset(); document.getElementById("wlCity").value = "Warsaw"; }
    }).catch(function () {
      show(t("msg_error"), "error");
    }).finally(function () { if (timer) clearTimeout(timer); submit.disabled = false; });
  });
})();
