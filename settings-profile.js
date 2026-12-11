// =====================================
// CHANCE — SETTINGS PROFILE MODULE
// Phase 2: saves to Supabase (via ChanceBackend) as well as
// localStorage, so Settings, Discover and the top bar stay in sync.
// =====================================

document.addEventListener("DOMContentLoaded", () => {
    // No stock avatars of real people. See onboarding.js:
    // a user must upload a photo of themselves, or use initials.
    const avatarOptions = [];

    const interestOptions = [
        "Travel", "Photography", "Music", "Technology", "Art", "Sports",
        "Books", "Nature", "Movies", "Cooking", "Gaming", "Fitness"
    ];

    const locationOptions = [
        "Warsaw, Poland", "London, United Kingdom", "Paris, France",
        "Berlin, Germany", "New York, USA", "Tokyo, Japan"
    ];

    const avatarGrid = document.getElementById("settings-avatar-grid");
    const interestGrid = document.getElementById("settings-interest-grid");
    const saveButton = document.getElementById("save-profile-btn");

    if (!avatarGrid || !interestGrid || !saveButton) return;

    let selectedAvatar = ""; // no default avatar — user must choose
    let selectedInterests = [];

    const $ = id => document.getElementById(id);

    function getProfile() {
        try {
            return JSON.parse(localStorage.getItem("chanceUser")) || {};
        } catch {
            return {};
        }
    }

    function generateAgeOptions() {
        const ageSelect = $("settings-age");
        if (!ageSelect) return;
        ageSelect.innerHTML = "";
        for (let age = 18; age <= 100; age++) {
            const option = document.createElement("option");
            option.value = String(age);
            option.textContent = String(age);
            ageSelect.appendChild(option);
        }
    }

    function generateLocations() {
        const locationSelect = $("settings-location");
        if (!locationSelect) return;
        locationSelect.innerHTML = "";
        locationOptions.forEach(location => {
            const option = document.createElement("option");
            option.value = location;
            option.textContent = location;
            locationSelect.appendChild(option);
        });
    }

    function generateAvatars() {
        // Replace the old stock-face grid with an upload control.
        // The grid element in index.html becomes the upload area.
        avatarGrid.innerHTML = "";
        const label = document.createElement("label");
        label.className = "settings-avatar-option";
        label.style.display = "block";
        label.style.padding = "12px";
        label.innerHTML = `
            <span>Upload a photo of yourself</span><br>
            <small>JPEG, PNG or WebP, max 5 MB. Do not use a photo of someone else.</small><br>
            <input type="file" id="settings-photo-upload" accept="image/jpeg,image/png,image/webp" style="margin-top:8px;max-width:100%;">`;
        avatarGrid.appendChild(label);
        const input = label.querySelector("#settings-photo-upload");
        if (input) {
            input.addEventListener("change", async () => {
                const file = input.files && input.files[0];
                if (!file || !window.ChanceBackend) return;
                try {
                    const result = await window.ChanceBackend.uploadProfilePhoto(file);
                    selectedAvatar = result.url;
                    updateAvatarSelection();
                } catch (error) {
                    alert(error.message || "Photo upload failed.");
                }
            });
        }
    }

    function updateAvatarSelection() {
        const preview = $("settings-avatar-preview");
        if (preview) { preview.src = selectedAvatar || ""; preview.hidden = !selectedAvatar; }
    }

    function generateInterests() {
        interestGrid.innerHTML = "";
        interestOptions.forEach(interest => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "settings-interest-option";
            button.textContent = interest;
            button.addEventListener("click", () => {
                if (selectedInterests.includes(interest)) {
                    selectedInterests = selectedInterests.filter(item => item !== interest);
                } else {
                    selectedInterests.push(interest);
                }
                updateInterestSelection();
            });
            interestGrid.appendChild(button);
        });
    }

    function updateInterestSelection() {
        document.querySelectorAll(".settings-interest-option").forEach(button => {
            button.classList.toggle("selected", selectedInterests.includes(button.textContent));
        });
    }

    function renderProfileDetails(profile = getProfile()) {
        const name = profile.name || "Chance User";
        const age = profile.age ? `${profile.age}` : "Not set";
        const location = profile.location || "Not set";
        const bio = profile.bio || "No bio added yet.";
        const interests = Array.isArray(profile.interests) ? profile.interests : [];
        const image = profile.image || ""; // no stock face fallback

        // Fix 10: the profile avatar now lives in the sidebar header
        // (top-right circle), not in the main section. Photo if the
        // user uploaded one, otherwise their initial.
        const initial = $("sidebar-avatar-initial");
        if (initial) initial.textContent = name.charAt(0).toUpperCase();

        const topbarImage = $("sidebar-avatar-image");
        if (topbarImage) {
            topbarImage.src = image;
            topbarImage.hidden = !profile.image;
            if (initial) initial.hidden = Boolean(profile.image);
        }

        const popoverAvatar = $("popover-avatar");
        if (popoverAvatar) popoverAvatar.src = image;
        if ($("popover-name")) $("popover-name").textContent = name;
        if ($("popover-age")) $("popover-age").textContent = age;
        if ($("popover-location")) $("popover-location").textContent = location;
        if ($("popover-bio")) $("popover-bio").textContent = bio;

        const popoverInterests = $("popover-interests");
        if (popoverInterests) {
            popoverInterests.innerHTML = "";
            if (interests.length) {
                interests.forEach(item => {
                    const tag = document.createElement("span");
                    tag.className = "profile-popover-tag";
                    tag.textContent = item;
                    popoverInterests.appendChild(tag);
                });
            } else {
                const empty = document.createElement("small");
                empty.textContent = "No interests selected yet.";
                popoverInterests.appendChild(empty);
            }
        }
    }

    function loadSettingsProfile() {
        const profile = getProfile();
        if ($("settings-name")) $("settings-name").value = profile.name || "";
        if ($("settings-age")) $("settings-age").value = String(profile.age || "18");
        if ($("settings-location")) $("settings-location").value = profile.location || locationOptions[0];
        if ($("settings-bio")) $("settings-bio").value = profile.bio || "";

        selectedAvatar = typeof profile.image === "string" && profile.image ? profile.image : "";
        selectedInterests = Array.isArray(profile.interests)
            ? profile.interests.filter(item => interestOptions.includes(item))
            : [];

        updateAvatarSelection();
        updateInterestSelection();
        renderProfileDetails(profile);
    }

    async function saveSettingsProfile() {
        const name = $("settings-name").value.trim();
        const age = $("settings-age").value;
        const location = $("settings-location").value;
        const bio = $("settings-bio").value.trim();

        if (!name) {
            alert("Please enter a display name.");
            $("settings-name").focus();
            return;
        }

        const updatedProfile = {
            ...getProfile(),
            name,
            age,
            location,
            image: selectedAvatar,
            bio,
            interests: [...selectedInterests]
        };

        localStorage.setItem("chanceUser", JSON.stringify(updatedProfile));
        renderProfileDetails(updatedProfile);
        document.dispatchEvent(new CustomEvent("chance:profileUpdated", { detail: updatedProfile }));

        // Phase 2: also save to Supabase. If this fails, the local
        // save above is kept, and the user is told.
        try {
            if (window.ChanceBackend) {
                await window.ChanceBackend.saveProfile({
                    first_name: name,
                    age: Number(age),
                    location,
                    avatar_url: selectedAvatar,
                    bio,
                    interests: [...selectedInterests]
                });
            }
        } catch (error) {
            console.error("Could not save profile to Supabase.", error);
            const message = $("settings-save-message");
            if (message) {
                message.textContent = "Saved locally — Supabase save failed.";
                message.classList.add("show");
                window.setTimeout(() => message.classList.remove("show"), 3000);
            }
            return;
        }

        const message = $("settings-save-message");
        if (message) {
            message.textContent = "✓ Profile updated successfully!";
            message.classList.add("show");
            window.setTimeout(() => message.classList.remove("show"), 3000);
        }
    }

    function setupProfilePopover() {
        const trigger = $("sidebar-avatar-button");
        const popover = $("profile-popover");
        if (!trigger || !popover) return;

        function closePopover() {
            popover.hidden = true;
            trigger.setAttribute("aria-expanded", "false");
        }

        trigger.addEventListener("click", event => {
            event.stopPropagation();
            const willOpen = popover.hidden;
            popover.hidden = !willOpen;
            trigger.setAttribute("aria-expanded", String(willOpen));
            if (willOpen) renderProfileDetails();
        });

        document.addEventListener("click", event => {
            if (!popover.contains(event.target) && !trigger.contains(event.target)) closePopover();
        });

        document.addEventListener("keydown", event => {
            if (event.key === "Escape") closePopover();
        });

        const editButton = $("profile-edit-button");
        if (editButton) {
            editButton.addEventListener("click", () => {
                closePopover();
                const settingsNav = document.querySelector('.nav-link[data-page="settings"]');
                if (settingsNav) settingsNav.click();
            });
        }
    }

    generateAgeOptions();
    generateLocations();
    generateAvatars();
    generateInterests();
    loadSettingsProfile();
    setupProfilePopover();

    // Refresh the settings UI after Supabase authentication loads the account profile.
    document.addEventListener("chance:authenticated", () => {
        loadSettingsProfile();
    });

    // Capture phase prevents the older profile-save listener from also firing.
    document.addEventListener("click", event => {
        const button = event.target.closest("#save-profile-btn");
        if (!button) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        saveSettingsProfile();
    }, true);
});
