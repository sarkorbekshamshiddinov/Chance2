// =====================================
// CHANCE — REAL APPLICATION (Phase 2)
// Profiles, likes, matches and messages now come from Supabase.
// No demo profiles. No fake likes or messages.
// =====================================

// Discover candidates loaded from Supabase (see loadDiscoverProfiles).
// Shape: { id (uuid), name, age, location, bio, interests[], image }
let profiles = [];
let profilesLoading = false;
let profilesLoaded = false;

let currentUserId = null;


// =====================================
// APPLICATION STATE
// =====================================

let currentProfileIndex = 0;

let likedProfiles = [];

let skippedProfiles = [];

// Matches: { match_id (uuid), id (other user's uuid), name, age,
//            location, bio, interests[], image }
let matches = [];

// conversations[match_id] = [{ sender: "me"|"them", text, time }]
let conversations = {};

let activeConversationId = null;
let activeMatchId = null;
let realtimeChannel = null;


let currentUser = {

    name: "Chance User",

    bio: ""

};


let settings = {

    darkMode: false,

    matchNotifications: true,

    messageNotifications: true,

    profileVisibility: true

};


// =====================================
// LOCAL STORAGE
// =====================================

function saveSettings() {

    localStorage.setItem(
        "chanceSettings",
        JSON.stringify(settings)
    );

}


function loadSettings() {

    const savedSettings = localStorage.getItem("chanceSettings");

    if (savedSettings) {

        try {

            settings = {
                ...settings,
                ...JSON.parse(savedSettings)
            };

        } catch (error) {

            console.error("Could not load settings.", error);

        }

    }

}


function saveUserProfile() {

    localStorage.setItem(
        "chanceUser",
        JSON.stringify(currentUser)
    );

}


function loadUserProfile() {

    const savedUser = localStorage.getItem("chanceUser");

    if (savedUser) {

        try {

            currentUser = {
                ...currentUser,
                ...JSON.parse(savedUser)
            };

        } catch (error) {

            console.error("Could not load profile.", error);

        }

    }

}


// =====================================
// HTML ESCAPE
// =====================================

function escapeHTML(value) {

    return String(value).replace(/[&<>"']/g, character => {

        const entities = {

            "&": "&amp;",

            "<": "&lt;",

            ">": "&gt;",

            '"': "&quot;",

            "'": "&#039;"

        };

        return entities[character];

    });

}


// =====================================
// PHASE 2 — SUPABASE DATA LAYER
// =====================================

function getSupabase() {
    return window.ChanceSupabase || null;
}

function normalizeInterests(value) {
    if (Array.isArray(value)) return value.filter(v => typeof v === "string");
    return [];
}

function normalizeProfile(row) {
    return {
        id: row.id,
        name: row.first_name || "Chance User",
        age: row.age,
        location: row.location || "",
        bio: row.bio || "",
        interests: normalizeInterests(row.interests),
        image: row.avatar_url || ""
    };
}

function formatMessageTime(iso) {
    if (!iso) return "";
    return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}


// =====================================
// DISCOVER FILTERS (Fix 6) — client-side, no SQL needed.
// Filters by age and location after profiles load, so it
// works with the RPC and with the direct-query fallback.
// =====================================
let discoverFilters = { minAge: 18, maxAge: 100, location: "" };
try {
    const saved = JSON.parse(localStorage.getItem("chanceDiscoverFilters") || "null");
    if (saved) discoverFilters = { minAge: Number(saved.minAge) || 18, maxAge: Number(saved.maxAge) || 100, location: saved.location || "" };
} catch { /* keep defaults */ }

function matchesDiscoverFilters(profile) {
    const age = Number(profile.age);
    if (profile.age != null && (age < discoverFilters.minAge || age > discoverFilters.maxAge)) return false;
    if (discoverFilters.location && profile.location !== discoverFilters.location) return false;
    return true;
}

function applyDiscoverFiltersToList(list) {
    return (list || []).filter(matchesDiscoverFilters);
}

function initDiscoverFilters() {
    const minEl = document.getElementById("filter-min-age");
    const maxEl = document.getElementById("filter-max-age");
    const locEl = document.getElementById("filter-location");
    const statusEl = document.getElementById("filter-status");
    if (!minEl || !maxEl || !locEl) return;
    const fillAges = (el, selected) => {
        el.innerHTML = "";
        for (let a = 18; a <= 100; a++) {
            const o = document.createElement("option");
            o.value = String(a); o.textContent = String(a);
            if (a === selected) o.selected = true;
            el.appendChild(o);
        }
    };
    fillAges(minEl, discoverFilters.minAge);
    fillAges(maxEl, discoverFilters.maxAge);
    locEl.value = discoverFilters.location || "";
    const summaryEl = document.getElementById("filter-summary");
    const filtersEl = document.getElementById("discover-filters");
    const toggleBtn = document.getElementById("toggle-filters-btn");
    const updateSummary = () => {
        if (summaryEl) summaryEl.textContent = `${discoverFilters.minAge}–${discoverFilters.maxAge} · ${discoverFilters.location || "Anywhere"}`;
    };
    toggleBtn?.addEventListener("click", () => {
        const collapsed = filtersEl?.classList.toggle("collapsed");
        toggleBtn.setAttribute("aria-expanded", String(!collapsed));
        toggleBtn.textContent = collapsed ? "⚙ Filters" : "✕ Close";
    });
    const updateStatus = () => {
        updateSummary();
        if (statusEl) {
            const active = discoverFilters.location || discoverFilters.minAge !== 18 || discoverFilters.maxAge !== 100;
            statusEl.textContent = active
                ? `Showing ages ${discoverFilters.minAge}–${discoverFilters.maxAge}` + (discoverFilters.location ? ` in ${discoverFilters.location}` : "") + ` — ${profiles.length} profile(s) match.`
                : "";
        }
    };
    document.getElementById("apply-filters-btn")?.addEventListener("click", async () => {
        const min = Number(minEl.value), max = Number(maxEl.value);
        if (min > max) { alert("Minimum age can't be higher than maximum age."); return; }
        discoverFilters = { minAge: min, maxAge: max, location: locEl.value || "" };
        localStorage.setItem("chanceDiscoverFilters", JSON.stringify(discoverFilters));
        await loadDiscoverProfiles();
        updateStatus();
        filtersEl?.classList.add("collapsed");
        if (toggleBtn) { toggleBtn.setAttribute("aria-expanded", "false"); toggleBtn.textContent = "⚙ Filters"; }
        if (!profiles.length) showToast("No profiles match those filters. Try widening them.");
    });
    document.getElementById("clear-filters-btn")?.addEventListener("click", async () => {
        discoverFilters = { minAge: 18, maxAge: 100, location: "" };
        localStorage.removeItem("chanceDiscoverFilters");
        fillAges(minEl, 18); fillAges(maxEl, 100); locEl.value = "";
        await loadDiscoverProfiles();
        updateStatus();
    });
    // Keep status fresh whenever Discover is shown.
    document.querySelectorAll('[data-page="discover"]').forEach(l => l.addEventListener("click", () => setTimeout(updateStatus, 300)));
    updateStatus();
}

async function loadDiscoverProfiles() {
    const client = getSupabase();
    if (!client || !currentUserId || profilesLoading) return;
    profilesLoading = true;
    try {
        // Preferred: secure RPC from supabase-002-phase2.sql
        const { data, error } = await client.rpc("get_discover_profiles", { p_limit: 20 });
        if (error) throw error;
        profiles = applyDiscoverFiltersToList((data || []).map(normalizeProfile));
        currentProfileIndex = 0;
        profilesLoaded = true;
    } catch (error) {
        // Fallback if the Phase 2 SQL has not been run yet:
        // direct query, filtered in the client. Less private than
        // the RPC (it still respects RLS), but keeps the app working.
        console.warn("Discover RPC failed, using direct query.", error);
        const { data, error: qError } = await client
            .from("profiles")
            .select("id, first_name, age, location, avatar_url, bio, interests")
            .eq("is_visible", true)
            .neq("id", currentUserId)
            .not("age", "is", null)
            .order("last_active_at", { ascending: false })
            .limit(20);
        if (qError) {
            console.error("Could not load profiles.", qError);
            showToast("Could not load profiles. Please try again.");
            profiles = [];
        } else {
            const seen = new Set([...likedProfiles, ...skippedProfiles]);
            profiles = applyDiscoverFiltersToList((data || []).map(normalizeProfile).filter(p => !seen.has(p.id)));
            currentProfileIndex = 0;
            profilesLoaded = true;
        }
    } finally {
        profilesLoading = false;
    }
    showProfile();
}

async function recordSwipe(profileId, isLike) {
    const client = getSupabase();
    if (!client || !currentUserId) throw new Error("Not signed in.");
    const { error } = await client.from("user_likes").upsert(
        { liker_id: currentUserId, liked_id: profileId, is_like: isLike },
        { onConflict: "liker_id,liked_id" }
    );
    if (error) throw error;
}

async function findMatchWith(otherUserId) {
    const client = getSupabase();
    const a = currentUserId < otherUserId ? currentUserId : otherUserId;
    const b = currentUserId < otherUserId ? otherUserId : currentUserId;
    const { data, error } = await client
        .from("matches")
        .select("id, user_a, user_b, created_at")
        .eq("user_a", a)
        .eq("user_b", b)
        .maybeSingle();
    if (error) throw error;
    return data || null;
}

async function loadMatches() {
    const client = getSupabase();
    if (!client || !currentUserId) return;
    const { data, error } = await client
        .from("matches")
        .select("id, user_a, user_b")
        .or(`user_a.eq.${currentUserId},user_b.eq.${currentUserId}`)
        .order("created_at", { ascending: false });
    if (error) { console.error("Could not load matches.", error); return; }
    if (!data || data.length === 0) { matches = []; renderMatches(); renderConversations(); return; }
    const otherIds = data.map(m => m.user_a === currentUserId ? m.user_b : m.user_a);
    const { data: profs, error: pError } = await client
        .from("profiles")
        .select("id, first_name, age, location, avatar_url, bio, interests")
        .in("id", otherIds);
    if (pError) { console.error("Could not load match profiles.", pError); return; }
    const byId = new Map((profs || []).map(p => [p.id, normalizeProfile(p)]));
    matches = data.map(m => {
        const otherId = m.user_a === currentUserId ? m.user_b : m.user_a;
        const p = byId.get(otherId) || { id: otherId, name: "Chance User", age: "", location: "", bio: "", interests: [], image: "" };
        return { ...p, match_id: m.id };
    });
    renderMatches();
    await loadLastMessages();
    renderConversations();
}

async function loadLastMessages() {
    const client = getSupabase();
    if (!client) return;
    for (const match of matches) {
        const { data } = await client
            .from("messages")
            .select("body, sender_id, created_at")
            .eq("match_id", match.match_id)
            .order("created_at", { ascending: false })
            .limit(1);
        const last = data && data[0];
        conversations[match.match_id] = last ? [{
            sender: last.sender_id === currentUserId ? "me" : "them",
            text: last.body,
            time: formatMessageTime(last.created_at)
        }] : [];
    }
}

async function loadMessagesForMatch(matchId) {
    const client = getSupabase();
    if (!client) return [];
    const { data, error } = await client
        .from("messages")
        .select("id, sender_id, body, created_at")
        .eq("match_id", matchId)
        .order("created_at", { ascending: true });
    if (error) { console.error("Could not load messages.", error); return []; }
    return (data || []).map(m => ({
        sender: m.sender_id === currentUserId ? "me" : "them",
        text: m.body,
        time: formatMessageTime(m.created_at)
    }));
}

function subscribeToMessages() {
    const client = getSupabase();
    if (!client || realtimeChannel) return;
    realtimeChannel = client
        .channel("chance-messages")
        .on("postgres_changes",
            { event: "INSERT", schema: "public", table: "messages" },
            async (payload) => {
                const msg = payload.new;
                if (!msg || msg.sender_id === currentUserId) return;
                // Only for a match we know about (RLS already limits this).
                if (!matches.some(m => m.match_id === msg.match_id)) {
                    await loadMatches();
                }
                const item = { sender: "them", text: msg.body, time: formatMessageTime(msg.created_at) };
                conversations[msg.match_id] = [...(conversations[msg.match_id] || []), item];
                renderConversations();
                if (msg.match_id === activeMatchId) {
                    const match = matches.find(m => m.match_id === msg.match_id);
                    if (match) renderChat(match);
                } else if (settings.messageNotifications) {
                    showToast("New message ♡");
                }
            })
        .on("postgres_changes",
            { event: "INSERT", schema: "public", table: "matches" },
            async () => { await loadMatches(); })
        .subscribe();
}


// =====================================
// DISCOVER
// =====================================

function showProfile() {

    const profileCard = document.getElementById("profile-card");

    if (!profileCard) return;

    if (!settings.profileVisibility) {

        profileCard.innerHTML = `

            <div class="end-message">

                <h2>Profile Hidden</h2>

                <p>Your profile visibility is turned off.</p>

                <button class="continue-btn" id="open-settings-btn">

                    Open Settings

                </button>

            </div>

        `;


        document.getElementById("open-settings-btn")
            .addEventListener("click", () => openPage("settings"));

        return;

    }

    if (!profilesLoaded) {
        profileCard.innerHTML = `
            <div class="end-message">
                <h2>Loading profiles…</h2>
                <p>Finding people near you.</p>
            </div>`;
        return;
    }


    if (currentProfileIndex >= profiles.length) {

        showEndMessage();

        return;

    }


    const profile = profiles[currentProfileIndex];


    profileCard.innerHTML = `

        <div class="profile-image">

            <img
                src="${profile.image}"
                alt="Profile photo">

            <div class="image-overlay"></div>

            <div class="profile-badge">
                ✦ New Connection
            </div>

            <div class="profile-info">

                <h2>
                    ${escapeHTML(profile.name)}, ${profile.age}
                </h2>

                <p>
                    📍 ${escapeHTML(profile.location)}
                </p>

                <p>
                    ${escapeHTML(profile.bio)}
                </p>

                <div class="interests-container">

                    ${profile.interests.map(interest => `

                        <span class="interest-tag">
                            ${escapeHTML(interest)}
                        </span>

                    `).join("")}

                </div>

            </div>

        </div>


        <div class="profile-actions">

            <button id="skip-btn"
                    class="action-btn skip-btn">
                ✕
            </button>

            <button id="like-btn"
                    class="action-btn like-btn">
                ♡
            </button>

        </div>

        <div class="profile-safety">
            <select id="report-reason" aria-label="Report reason">
                <option value="fake_profile">Fake profile</option>
                <option value="inappropriate_photo">Inappropriate photo</option>
                <option value="harassment">Harassment</option>
                <option value="spam">Spam</option>
                <option value="underage">Underage</option>
                <option value="other">Other</option>
            </select>
            <button type="button" class="safety-btn" id="report-btn">Report</button>
            <button type="button" class="safety-btn danger-btn" id="block-btn">Block</button>
        </div>

    `;


    document.getElementById("skip-btn")
        .addEventListener("click", skipProfile);

    document.getElementById("like-btn")
        .addEventListener("click", likeProfile);

    document.getElementById("block-btn")
        .addEventListener("click", blockProfile);

    document.getElementById("report-btn")
        .addEventListener("click", reportProfile);

}


// =====================================
// SKIP
// =====================================

async function skipProfile() {

    if (currentProfileIndex >= profiles.length) return;

    const profile = profiles[currentProfileIndex];

    skippedProfiles.push(profile.id);
    currentProfileIndex++;
    showProfile();

    try {
        await recordSwipe(profile.id, false);
    } catch (error) {
        console.error("Could not save pass.", error);
        showToast("Pass was not saved. Please try again.");
    }

}


// =====================================
// LIKE — real: writes to user_likes, match is created
// by the database trigger only on a mutual like.
// =====================================

async function likeProfile() {

    if (currentProfileIndex >= profiles.length) return;

    const profile = profiles[currentProfileIndex];

    likedProfiles.push(profile.id);
    currentProfileIndex++;
    showProfile();

    try {
        await recordSwipe(profile.id, true);
        const matchRow = await findMatchWith(profile.id);
        if (matchRow) {
            const match = { ...profile, match_id: matchRow.id };
            if (!matches.some(m => m.match_id === matchRow.id)) {
                matches.unshift(match);
                conversations[matchRow.id] = [];
            }
            renderMatches();
            renderConversations();
            showMatch(profile);
            if (settings.matchNotifications) showToast("You have a new match! ♡");
        } else {
            showToast("Like sent successfully ♡");
        }
    } catch (error) {
        console.error("Could not save like.", error);
        showToast("Like was not saved. Please try again.");
    }

}



// =====================================
// MATCH MODAL
// =====================================

function showMatch(profile) {

    const modal = document.createElement("div");

    modal.className = "match-overlay";


    modal.innerHTML = `

        <div class="match-modal">

            <div class="match-heart">∞</div>

            <h2>It's a Match!</h2>

            <p>
                You and ${escapeHTML(profile.name)}
                liked each other.
                A new connection begins!
            </p>

            <button class="continue-btn">
                Continue Exploring
            </button>

        </div>

    `;


    document.body.appendChild(modal);


    modal.querySelector(".continue-btn").addEventListener("click", () => {

        modal.remove();

    });

}


// =====================================
// BLOCK & REPORT (Fix 7) — uses the blocks / reports
// tables from Phase 1. No new SQL needed.
// =====================================

async function blockProfile() {
    if (currentProfileIndex >= profiles.length) return;
    const profile = profiles[currentProfileIndex];
    if (!confirm(`Block ${profile.name}? You won't see them again, and they won't see you.`)) return;
    const client = getSupabase();
    currentProfileIndex++;
    showProfile();
    try {
        if (!client || !currentUserId) throw new Error("Not signed in.");
        const { error } = await client.from("blocks").insert({ blocker_id: currentUserId, blocked_id: profile.id });
        if (error) throw error;
        showToast("Blocked. You won't see them again.");
    } catch (error) {
        console.error("Could not block.", error);
        showToast("Could not block. Please try again.");
    }
}

async function reportProfile() {
    if (currentProfileIndex >= profiles.length) return;
    const profile = profiles[currentProfileIndex];
    const reason = document.getElementById("report-reason")?.value || "other";
    if (!confirm(`Report ${profile.name} for "${reason.replaceAll("_", " ")}"?`)) return;
    const client = getSupabase();
    currentProfileIndex++;
    showProfile();
    try {
        if (!client || !currentUserId) throw new Error("Not signed in.");
        const { error } = await client.from("reports").insert({ reporter_id: currentUserId, reported_id: profile.id, reason });
        if (error) throw error;
        showToast("Thanks — your report was sent for review.");
    } catch (error) {
        console.error("Could not report.", error);
        showToast("Could not send the report. Please try again.");
    }
}


// =====================================
// END OF PROFILES
// =====================================

function showEndMessage() {

    const profileCard = document.getElementById("profile-card");


    profileCard.innerHTML = `

        <div class="end-message">

            <h2>You've seen everyone! ♡</h2>

            <p>
                You've seen everyone for now. Check back later for new profiles.
            </p>

            <p>
                Total Matches: ${matches.length}
            </p>

            <button class="continue-btn" id="restart-btn">
                Check Again
            </button>

        </div>

    `;


    document.getElementById("restart-btn").addEventListener("click", async () => {

        currentProfileIndex = 0;

        await loadDiscoverProfiles();

        showToast("Checked for new profiles.");

    });

}


// =====================================
// MATCHES
// =====================================

function renderMatches() {

    const grid = document.getElementById("matches-grid");

    const count = document.getElementById("matches-count");


    count.textContent = matches.length;


    if (matches.length === 0) {

        grid.innerHTML = `

            <div class="no-matches">

                <h3>No matches yet ♡</h3>

                <p>Your connections will appear here.</p>

            </div>

        `;

        return;

    }


    grid.innerHTML = matches.map(profile => `

        <div class="match-card" data-id="${profile.match_id}">

            <img
                src="${profile.image}"
                alt="Match profile">

            <h3>
                ${escapeHTML(profile.name)}, ${profile.age}
            </h3>

            <p class="match-status">
                ♡ It's a Match!
            </p>

        </div>

    `).join("");


    document.querySelectorAll(".match-card").forEach(card => {

        card.addEventListener("click", () => {

            openConversation(card.dataset.id);

        });

    });

}


// =====================================
// CREATE CONVERSATION — Phase 2: no fake greeting.
// Messages are loaded from the database in openConversation.
// =====================================

function createConversation(profile) {
    const matchId = profile.match_id || profile.id;
    if (!conversations[matchId]) conversations[matchId] = [];
}


// =====================================
// CONVERSATION LIST
// =====================================

function renderConversations() {

    const list = document.getElementById("conversation-list");


    if (matches.length === 0) {

        list.innerHTML = `

            <div class="no-matches">
                No conversations yet.
            </div>

        `;

        return;

    }


    list.innerHTML = matches.map(profile => {

        const messages = conversations[profile.match_id] || [];

        const lastMessage = messages.length
            ? messages[messages.length - 1].text
            : "Start a conversation";


        return `

            <div class="conversation-item
                ${activeConversationId === profile.match_id ? "active" : ""}"
                data-id="${profile.match_id}">

                <img
                    src="${profile.image}"
                    class="conversation-avatar"
                    alt="Match profile">

                <div class="conversation-details">

                    <strong>
                        ${escapeHTML(profile.name)}
                    </strong>

                    <p>
                        ${escapeHTML(lastMessage)}
                    </p>

                </div>

            </div>

        `;

    }).join("");


    document.querySelectorAll(".conversation-item").forEach(item => {

        item.addEventListener("click", () => {

            openConversation(item.dataset.id);

        });

    });

}


// =====================================
// OPEN CONVERSATION — match_id is the key now, not profile id
// =====================================

async function openConversation(matchId) {

    activeConversationId = matchId;
    activeMatchId = matchId;

    openPage("messages");

    renderConversations();


    const profile = matches.find(p => p.match_id === matchId);

    if (!profile) return;

    conversations[matchId] = await loadMessagesForMatch(matchId);

    renderChat(profile);

}


// =====================================
// CHAT
// =====================================

function renderChat(profile) {

    const chatPanel = document.getElementById("chat-panel");

    const messages = conversations[profile.match_id] || [];


    chatPanel.innerHTML = `

        <div class="chat-header">

            <img
                src="${profile.image}"
                alt="Match profile">

            <div>

                <h3>${escapeHTML(profile.name)}</h3>

                <p>Matched on Chance</p>

            </div>

        </div>


        <div class="chat-messages" id="chat-messages">

            ${messages.map(message => `

                <div class="message ${message.sender === "me" ? "sent" : "received"}">

                    ${escapeHTML(message.text)}

                    <span class="message-time">
                        ${escapeHTML(message.time)}
                    </span>

                </div>

            `).join("")}

        </div>


        <form class="chat-input-area" id="chat-form">

            <input
                type="text"
                id="message-input"
                placeholder="Write a message..."
                maxlength="500"
                autocomplete="off"
                required>

            <button type="submit" class="send-button">
                Send
            </button>

        </form>

    `;


    document.getElementById("chat-form").addEventListener("submit", event => {

        event.preventDefault();

        sendMessage(profile.match_id);

    });


    scrollChatToBottom();

}


// =====================================
// SEND MESSAGE
// =====================================

async function sendMessage(matchId) {

    const input = document.getElementById("message-input");

    const text = input.value.trim();


    if (!text) return;

    const client = getSupabase();
    if (!client || !currentUserId) {
        showToast("You are not signed in.");
        return;
    }

    // Optimistic UI, then save to Supabase. If the save fails
    // (e.g. no match / RLS), remove the optimistic message.
    const item = { sender: "me", text, time: getCurrentTime() };
    conversations[matchId] = [...(conversations[matchId] || []), item];
    const profile = matches.find(p => p.match_id === matchId);
    if (profile) renderChat(profile);
    renderConversations();

    const { error } = await client.from("messages").insert({
        match_id: matchId,
        sender_id: currentUserId,
        body: text
    });
    if (error) {
        console.error("Could not send message.", error);
        conversations[matchId] = (conversations[matchId] || []).filter(m => m !== item);
        if (profile) renderChat(profile);
        renderConversations();
        showToast("Message was not sent. Please try again.");
    }

}


// =====================================
// TIME
// =====================================

function getCurrentTime() {

    return new Date().toLocaleTimeString([], {

        hour: "2-digit",

        minute: "2-digit"

    });

}


// =====================================
// SCROLL CHAT
// =====================================

function scrollChatToBottom() {

    const messages = document.getElementById("chat-messages");

    if (messages) {

        messages.scrollTop = messages.scrollHeight;

    }

}


// =====================================
// PAGE NAVIGATION
// =====================================

// =====================================
// HOME — dashboard, different from Discover
// =====================================

function renderHome() {
    // Prefer the saved profile (localStorage) over the default
    // "Chance User" — on a fresh page load currentUser is still
    // the default until auth finishes, which is why Home showed
    // "Chance User" / "C" instead of jamshid / "J".
    const savedProfile = (() => { try { return JSON.parse(localStorage.getItem("chanceUser")) || {}; } catch { return {}; } })();
    const name = savedProfile.name || currentUser.name || "Chance User";
    const greeting = document.getElementById("home-greeting");
    if (greeting) greeting.textContent = "Welcome back, " + name;
    const nameEl = document.getElementById("home-name");
    if (nameEl) nameEl.textContent = name;
    const meta = document.getElementById("home-meta");
    if (meta) {
        const profile = (() => { try { return JSON.parse(localStorage.getItem("chanceUser")) || {}; } catch { return {}; } })();
        const parts = [];
        if (profile.age) parts.push(profile.age);
        if (profile.location) parts.push(profile.location);
        meta.textContent = parts.join(" · ") || "Complete your profile to get discovered.";
    }
    const bio = document.getElementById("home-bio");
    if (bio) bio.textContent = currentUser.bio || "No bio added yet.";
    const interestsEl = document.getElementById("home-interests");
    if (interestsEl) {
        const profile = (() => { try { return JSON.parse(localStorage.getItem("chanceUser")) || {}; } catch { return {}; } })();
        const interests = profile.interests || [];
        interestsEl.innerHTML = interests.length
            ? interests.map(i => `<span>${i}</span>`).join("")
            : "<span>No interests yet</span>";
    }
    const img = document.getElementById("home-avatar-image");
    const initial = document.getElementById("home-avatar-initial");
    const profile = (() => { try { return JSON.parse(localStorage.getItem("chanceUser")) || {}; } catch { return {}; } })();
    if (img && initial) {
        if (profile.image) { img.src = profile.image; img.hidden = false; initial.hidden = true; }
        else { img.hidden = true; initial.hidden = false; initial.textContent = (name || "C").charAt(0).toUpperCase(); }
    }
    const m = document.getElementById("home-stat-matches");
    if (m) m.textContent = String(matches.length || 0);
    const msgCount = Object.values(conversations || {}).reduce((n, list) => n + (list ? list.length : 0), 0);
    const msgEl = document.getElementById("home-stat-messages");
    if (msgEl) msgEl.textContent = String(msgCount);
    const hint = document.getElementById("home-hint");
    if (hint) hint.textContent = matches.length
        ? "You have " + matches.length + " match" + (matches.length === 1 ? "" : "es") + " — say hello in Messages."
        : "Start in Discover — like someone, and if they like you back, you'll match.";
}

document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll("[data-goto]").forEach(btn => {
        btn.addEventListener("click", () => openPage(btn.dataset.goto));
    });
    const editBtn = document.getElementById("home-edit-profile");
    if (editBtn) editBtn.addEventListener("click", toggleHomeEdit);
    const saveBtn = document.getElementById("home-edit-save");
    if (saveBtn) saveBtn.addEventListener("click", saveHomeEdit);
    const cancelBtn = document.getElementById("home-edit-cancel");
    if (cancelBtn) cancelBtn.addEventListener("click", () => {
        const card = document.getElementById("home-edit-card");
        if (card) card.hidden = true;
    });
    initHomeEditForm();
    // Render home on first load, once the user is known.
    setTimeout(renderHome, 500);
});


// =====================================
// EDIT PROFILE ON HOME (Fix 15)
// The edit form lives on Home itself, so the user
// doesn't have to go to Settings to change their
// name, age, location, bio or interests.
// =====================================

const HOME_INTERESTS = ["Travel", "Photography", "Music", "Technology", "Art", "Sports", "Books", "Nature", "Movies", "Cooking", "Gaming", "Fitness"];
let homeEditInterests = [];

function getSavedProfile() {
    try { return JSON.parse(localStorage.getItem("chanceUser")) || {}; } catch { return {}; }
}

function initHomeEditForm() {
    const ageEl = document.getElementById("home-edit-age");
    if (ageEl && !ageEl.options.length) {
        for (let age = 18; age <= 100; age++) {
            const opt = document.createElement("option");
            opt.value = String(age);
            opt.textContent = String(age);
            ageEl.appendChild(opt);
        }
    }
    const grid = document.getElementById("home-edit-interests");
    if (grid && !grid.children.length) {
        HOME_INTERESTS.forEach(interest => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "settings-interest-btn";
            btn.textContent = interest;
            btn.addEventListener("click", () => {
                const i = homeEditInterests.indexOf(interest);
                if (i >= 0) homeEditInterests.splice(i, 1);
                else homeEditInterests.push(interest);
                btn.classList.toggle("selected", homeEditInterests.includes(interest));
            });
            grid.appendChild(btn);
        });
    }
}

function toggleHomeEdit() {
    const card = document.getElementById("home-edit-card");
    if (!card) return;
    if (!card.hidden) { card.hidden = true; return; }
    const profile = getSavedProfile();
    const nameEl = document.getElementById("home-edit-name");
    if (nameEl) nameEl.value = profile.name || currentUser.name || "";
    const ageEl = document.getElementById("home-edit-age");
    if (ageEl) ageEl.value = String(profile.age || 18);
    const locEl = document.getElementById("home-edit-location");
    if (locEl) locEl.value = profile.location || "Warsaw, Poland";
    const bioEl = document.getElementById("home-edit-bio");
    if (bioEl) bioEl.value = profile.bio || "";
    homeEditInterests = Array.isArray(profile.interests) ? [...profile.interests] : [];
    document.querySelectorAll("#home-edit-interests .settings-interest-btn").forEach(btn => {
        btn.classList.toggle("selected", homeEditInterests.includes(btn.textContent));
    });
    card.hidden = false;
    card.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function saveHomeEdit() {
    const name = document.getElementById("home-edit-name")?.value.trim();
    if (!name) { alert("Please enter a display name."); return; }
    const age = document.getElementById("home-edit-age")?.value || "18";
    const location = document.getElementById("home-edit-location")?.value || "Warsaw, Poland";
    const bio = document.getElementById("home-edit-bio")?.value.trim() || "";
    const profile = { ...getSavedProfile(), name, age, location, bio, interests: [...homeEditInterests] };
    localStorage.setItem("chanceUser", JSON.stringify(profile));
    currentUser.name = name;
    currentUser.bio = bio;
    document.dispatchEvent(new CustomEvent("chance:profileUpdated", { detail: profile }));
    const msg = document.getElementById("home-edit-message");
    try {
        if (window.ChanceBackend) {
            await window.ChanceBackend.saveProfile({
                first_name: name,
                age: Number(age),
                location,
                avatar_url: profile.image || null,
                bio,
                interests: [...homeEditInterests]
            });
        }
    } catch (error) {
        console.error("Could not save profile to Supabase.", error);
        if (msg) { msg.textContent = "Saved locally — Supabase save failed."; msg.classList.add("show"); }
        renderHome();
        return;
    }
    if (msg) { msg.textContent = "✓ Profile updated successfully!"; msg.classList.add("show"); }
    setTimeout(() => {
        const card = document.getElementById("home-edit-card");
        if (card) card.hidden = true;
        if (msg) msg.classList.remove("show");
    }, 1200);
    renderHome();
}


function openPage(pageName) {

    document.querySelectorAll(".page-section").forEach(page => {

        page.classList.remove("active");

    });


    document.querySelectorAll(".nav-link").forEach(link => {

        link.classList.remove("active");

    });


    const selectedPage = document.getElementById(pageName + "-page");

    if (selectedPage) {

        selectedPage.classList.add("active");

    }


    const selectedLink = document.querySelector(
        `.nav-link[data-page="${pageName}"]`
    );

    if (selectedLink) {

        selectedLink.classList.add("active");

    }


    // Fix 12: no top bar any more — each page has its own
    // heading, so there is nothing to update here.

    if (pageName === "home") {

        renderHome();

    }


    if (pageName === "matches") {

        renderMatches();

    }


    if (pageName === "messages") {

        renderConversations();

    }

}


document.querySelectorAll(".nav-link").forEach(link => {

    link.addEventListener("click", event => {

        event.preventDefault();

        openPage(link.dataset.page);

    });

});


// =====================================
// SETTINGS — PROFILE
// =====================================

function initializeProfileSettings() {

    const nameInput = document.getElementById("settings-name");

    const bioInput = document.getElementById("settings-bio");


    nameInput.value = currentUser.name;

    bioInput.value = currentUser.bio;


    document.getElementById("save-profile-btn").addEventListener("click", async () => {

        const newName = nameInput.value.trim();

        const newBio = bioInput.value.trim();


        if (!newName) {

            showToast("Please enter a display name.");

            return;

        }


        currentUser.name = newName;

        currentUser.bio = newBio;


        saveUserProfile();

        updateTopbar();

        // Phase 1: also save to Supabase, not only localStorage.
        // If the backend is not ready yet, keep the local save.
        try {
            if (window.ChanceBackend) {
                await window.ChanceBackend.saveProfile({ first_name: newName, bio: newBio });
            }
        } catch (error) {
            console.error("Could not save profile to Supabase.", error);
            showToast("Saved locally — Supabase save failed.");
            return;
        }


        showToast("Profile updated successfully! ♡");

    });

}


// =====================================
// UPDATE TOPBAR
// =====================================

function updateTopbar() {
    // Fix 10: no topbar profile name any more — the avatar circle
    // in the sidebar header shows the initial instead.
    const initial = document.getElementById("sidebar-avatar-initial");
    if (initial) initial.textContent = (currentUser.name || "C").charAt(0).toUpperCase();
}
// =====================================
// UPDATE CURRENT USER
// =====================================

function setCurrentUserName(name) {

    currentUser.name = name;

    saveUserProfile();

    updateTopbar();

    const nameInput = document.getElementById("settings-name");

    if (nameInput) {
        nameInput.value = name;
    }

}


// =====================================
// SETTINGS — DARK MODE
// =====================================

function initializeDarkMode() {

    const toggle = document.getElementById("dark-mode-toggle");


    toggle.checked = settings.darkMode;

    applyDarkMode();


    toggle.addEventListener("change", () => {

        settings.darkMode = toggle.checked;

        applyDarkMode();

        saveSettings();


        showToast(
            settings.darkMode
                ? "Dark Mode enabled."
                : "Light Mode enabled."
        );

    });

}


function applyDarkMode() {

    document.body.classList.toggle(
        "dark-mode",
        settings.darkMode
    );

}


// =====================================
// SETTINGS — NOTIFICATIONS
// =====================================

function initializeNotifications() {

    const matchToggle = document.getElementById("match-notifications");

    const messageToggle = document.getElementById("message-notifications");


    matchToggle.checked = settings.matchNotifications;

    messageToggle.checked = settings.messageNotifications;


    matchToggle.addEventListener("change", () => {

        settings.matchNotifications = matchToggle.checked;

        saveSettings();

        showToast("Match notification preference updated.");

    });


    messageToggle.addEventListener("change", () => {

        settings.messageNotifications = messageToggle.checked;

        saveSettings();

        showToast("Message notification preference updated.");

    });

}


// =====================================
// SETTINGS — PRIVACY
// =====================================

function initializePrivacy() {

    const visibilityToggle = document.getElementById("profile-visibility");


    visibilityToggle.checked = settings.profileVisibility;


    visibilityToggle.addEventListener("change", async () => {

        settings.profileVisibility = visibilityToggle.checked;

        saveSettings();

        // Phase 1: sync visibility to Supabase profiles.is_visible.
        try {
            if (window.ChanceBackend) {
                await window.ChanceBackend.setVisibility(visibilityToggle.checked);
            }
        } catch (error) {
            console.error("Could not update visibility in Supabase.", error);
        }


        if (!settings.profileVisibility) {

            showToast("Profile visibility disabled.");

        } else {

            showToast("Profile visibility enabled.");

        }


        showProfile();

    });

}


// =====================================
// SETTINGS — LOG OUT
// =====================================

function initializeLogout() {

    document.getElementById("logout-btn").addEventListener("click", () => {

        const confirmed = confirm(
            "Are you sure you want to log out?"
        );

        if (!confirmed) return;

        // End the Supabase session. The database profile remains saved.
        if (!window.ChanceSupabase) {
            alert("Authentication service is unavailable. Please refresh and try again.");
            return;
        }

        window.ChanceSupabase.auth.signOut().then(({ error }) => {
            if (error) {
                alert("Could not log out: " + error.message);
                return;
            }
            localStorage.removeItem("chanceSettings");
            localStorage.removeItem("chanceUser");
            localStorage.removeItem("chanceOnboardingComplete");
            location.reload();
        });

    });

    // Fix 7: Delete account — two confirmations, then
    // ChanceBackend.deleteMyData() deletes the profile data
    // and signs the user out.
    document.getElementById("delete-account-btn")?.addEventListener("click", async () => {
        if (!confirm("Delete your Chance account and all your profile data? This can't be undone.")) return;
        if (!confirm("Are you really sure? Your profile, photos, likes, matches and messages will be deleted.")) return;
        try {
            if (window.ChanceBackend && window.ChanceBackend.deleteMyData) {
                await window.ChanceBackend.deleteMyData();
            } else {
                throw new Error("Delete is not available. Please refresh and try again.");
            }
        } catch (error) {
            alert("Could not delete your account: " + (error.message || "Please try again."));
        }
    });

}


// =====================================
// TOAST
// =====================================

function showToast(message) {

    const existingToast = document.querySelector(".chance-toast");

    if (existingToast) {

        existingToast.remove();

    }


    const toast = document.createElement("div");

    toast.className = "chance-toast";

    toast.textContent = message;


    document.body.appendChild(toast);


    setTimeout(() => {

        toast.classList.add("show");

    }, 10);


    setTimeout(() => {

        toast.classList.remove("show");


        setTimeout(() => {

            toast.remove();

        }, 300);

    }, 2800);

}


// =====================================
// INITIALIZE APPLICATION
// =====================================

async function loadRealData() {
    if (!currentUserId) return;
    await loadDiscoverProfiles();
    await loadMatches();
    subscribeToMessages();
}

function initializeApp() {

    loadSettings();

    loadUserProfile();


    initializeProfileSettings();

    initDiscoverFilters();

    initializeDarkMode();

    initializeNotifications();

    initializePrivacy();

    initializeLogout();


    updateTopbar();

    // Phase 2: do NOT show demo profiles. Wait for auth, then
    // load real Discover / Matches / Messages from Supabase.
    showProfile();
    renderMatches();
    renderConversations();

    document.addEventListener("chance:authenticated", async (event) => {
        currentUserId = event.detail?.user?.id || null;
        if (event.detail?.profile?.name) currentUser.name = event.detail.profile.name;
        if (event.detail?.profile?.bio) currentUser.bio = event.detail.profile.bio;
        updateTopbar();
        await loadRealData();
    });

    // If a session already exists when this runs, auth.js will
    // dispatch chance:authenticated shortly after. As a safety
    // net, also try to read the session once the client is ready.
    window.addEventListener("chance:supabase-ready", async () => {
        const client = getSupabase();
        if (!client || currentUserId) return;
        const { data } = await client.auth.getSession();
        if (data?.session?.user?.id) {
            currentUserId = data.session.user.id;
            await loadRealData();
        }
    });

}


// START APPLICATION

initializeApp();