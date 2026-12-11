// =====================================
// CHANCE — ONBOARDING MODULE
// =====================================

window.ChanceOnboarding = (() => {

    // No stock avatars. The old code offered 4 Unsplash photos of
    // real people as "avatars" — a user picking one would be
    // showing someone else's face as their own. That is
    // impersonation / catfishing, and it is wrong for a real
    // dating app. Users must upload a photo of themselves,
    // or use their initials (no face) until they do.
    const avatars = [];

    const interests = [
        "Travel",
        "Photography",
        "Music",
        "Technology",
        "Art",
        "Sports",
        "Books",
        "Nature",
        "Movies",
        "Cooking",
        "Gaming",
        "Fitness"
    ];

    const locations = [
        "Warsaw, Poland",
        "London, United Kingdom",
        "Paris, France",
        "Berlin, Germany",
        "New York, USA",
        "Tokyo, Japan"
    ];

    let profile = {};
    let currentStep = 0;
    let container = null;
    let onComplete = null;

    const stepNames = [
        "Basic Info",
        "Your Photo",
        "About Me",
        "Interests",
        "Review"
    ];


    // =====================================
    // START
    // =====================================

    function start(userName, authScreen, completeCallback) {

        container = authScreen;
        onComplete = completeCallback;

        // Fix: no defaults. Age, location and avatar used to be
        // pre-filled (18, Warsaw, first avatar), so a user who
        // skipped those steps still got them saved as if chosen.
        profile = {
            name: userName,
            age: "",
            location: "",
            image: "",
            useInitials: false,
            bio: "",
            interests: []
        };

        currentStep = 0;

        render();
    }


    // =====================================
    // ESCAPE HTML
    // =====================================

    function escapeHTML(value) {

        return String(value).replace(/[&<>"']/g, character => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        })[character]);

    }


    // =====================================
    // MAIN RENDER
    // =====================================

    function render() {

        container.innerHTML = `

            <div class="auth-container">

                <div class="auth-welcome">

                    <div class="auth-logo">

                        <svg viewBox="0 0 100 100"
                             fill="none"
                             xmlns="http://www.w3.org/2000/svg">

                            <path
                                d="M50 87 C39 78 12 59 12 37 C12 19 25 10 39 15 C45 17 49 22 50 28 C55 15 70 10 82 19 C99 33 86 58 50 87Z"
                                stroke="#403832"
                                stroke-width="5"
                                stroke-linejoin="round"/>

                            <path
                                d="M23 49 C31 35 42 35 50 49 C58 63 69 63 77 49 C69 35 58 35 50 49 C42 63 31 63 23 49Z"
                                stroke="#C77E76"
                                stroke-width="5"
                                stroke-linecap="round"/>

                        </svg>

                        <span>Chance</span>

                    </div>

                    <div class="auth-welcome-content">

                        <h1>
                            Let's build your profile.
                        </h1>

                        <p>
                            A few simple steps before entering Chance.
                        </p>

                    </div>

                    <div class="auth-welcome-footer">
                        Where connections become endless.
                    </div>

                </div>


                <div class="auth-form-section">

                    <div class="onboarding-container">

                        ${renderProgress()}

                        <div class="onboarding-content">

                            ${renderStep()}

                        </div>

                        <div class="onboarding-buttons">

                            <button
                                type="button"
                                id="onboarding-back"
                                class="onboarding-back-btn"
                                ${currentStep === 0 ? "disabled" : ""}>

                                Back

                            </button>

                            <button
                                type="button"
                                id="onboarding-next"
                                class="auth-primary-btn">

                                ${currentStep === 4 ? "Complete Profile" : "Continue"}

                            </button>

                        </div>

                        <p class="onboarding-note">
                            Chance Prototype · 18+ Concept
                        </p>

                    </div>

                </div>

            </div>

        `;

        initializeControls();
    }


    // =====================================
    // PROGRESS BAR
    // =====================================

    function renderProgress() {

        return `

            <div class="onboarding-header">

                <span class="onboarding-step-label">
                    STEP ${currentStep + 1} OF 5
                </span>

                <div class="onboarding-progress">

                    <div style="width:${((currentStep + 1) / 5) * 100}%"></div>

                </div>

                <div class="onboarding-step-names">

                    ${stepNames.map((step, index) => `

                        <span class="${index <= currentStep ? "active" : ""}">
                            ${step}
                        </span>

                    `).join("")}

                </div>

            </div>

        `;
    }


    // =====================================
    // STEP CONTENT
    // =====================================

    function renderStep() {

        switch (currentStep) {

            case 0:
                return renderBasicInfo();

            case 1:
                return renderAvatar();

            case 2:
                return renderBio();

            case 3:
                return renderInterests();

            case 4:
                return renderReview();

            default:
                return "";
        }
    }


    // =====================================
    // STEP 1 — BASIC INFORMATION
    // =====================================

    function renderBasicInfo() {

        return `

            <h2>Basic Information</h2>

            <p class="onboarding-description">
                Let's start with the basics of your demo profile.
            </p>

            <div class="onboarding-field">

                <label>Display Name</label>

                <input
                    type="text"
                    id="onboarding-name"
                    maxlength="30"
                    value="${escapeHTML(profile.name)}">

            </div>


            <div class="onboarding-field">

                <label>Demo Age</label>

                <select id="onboarding-age">

                    <option value="" disabled ${!profile.age ? "selected" : ""}>Select your age</option>

                    ${Array.from({ length: 83 }, (_, index) => {

                        const age = index + 18;

                        return `
                            <option
                                value="${age}"
                                ${String(age) === profile.age ? "selected" : ""}>

                                ${age}

                            </option>
                        `;

                    }).join("")}

                </select>

            </div>


            <div class="onboarding-field">

                <label>Demo Location</label>

                <select id="onboarding-location">

                    <option value="" disabled ${!profile.location ? "selected" : ""}>Select your location</option>

                    ${locations.map(location => `

                        <option
                            value="${location}"
                            ${location === profile.location ? "selected" : ""}>

                            ${location}

                        </option>

                    `).join("")}

                </select>

            </div>

        `;
    }


    // =====================================
    // STEP 2 — AVATAR
    // =====================================

    function renderAvatar() {

        return `

            <h2>Add Your Photo</h2>

            <p class="onboarding-description">
                Upload a clear photo of yourself. Do not use a photo of someone else — other people will think that person is you.
            </p>

            <div class="photo-upload-card">
                <div class="photo-preview">
                    ${profile.image
                        ? `<img src="${escapeHTML(profile.image)}" alt="Your uploaded photo">`
                        : `<div class="photo-preview-initial">${escapeHTML((profile.name || "C").charAt(0).toUpperCase())}</div>`}
                </div>
                <p class="photo-preview-caption" id="onboarding-photo-status">${profile.image ? "Photo uploaded — looking good." : profile.useInitials ? "Using your initials for now — no photo." : "This is how others will see you."}</p>
                <label class="photo-upload-btn" for="onboarding-photo">📷 &nbsp;Choose a photo</label>
                <input type="file" id="onboarding-photo" accept="image/jpeg,image/png,image/webp" capture="user" hidden>
                <p class="auth-hint">A clear photo of yourself, facing the camera. JPEG, PNG or WebP, max 5 MB. Do not use a photo of someone else.</p>
                <button type="button" class="auth-secondary-btn photo-initials-btn" id="onboarding-use-initials">Use my initials instead</button>
                <p class="auth-hint">Initials show just the first letter of your name. No face, no other person.</p>
            </div>

        `;
    }


    // =====================================
    // STEP 3 — BIO
    // =====================================

    function renderBio() {

        return `

            <h2>About Me</h2>

            <p class="onboarding-description">
                Write a short introduction for your demo profile.
            </p>

            <div class="onboarding-field">

                <label>Your Bio</label>

                <textarea
                    id="onboarding-bio"
                    maxlength="200"
                    placeholder="Tell us something interesting...">${escapeHTML(profile.bio)}</textarea>

                <small>Maximum 200 characters.</small>

            </div>

        `;
    }


    // =====================================
    // STEP 4 — INTERESTS
    // =====================================

    function renderInterests() {

        return `

            <h2>Your Interests</h2>

            <p class="onboarding-description">
                Select a few interests for your demo profile.
            </p>

            <div class="interest-grid">

                ${interests.map(interest => `

                    <button
                        type="button"
                        class="interest-option ${profile.interests.includes(interest) ? "selected" : ""}"
                        data-interest="${interest}">

                        ${interest}

                    </button>

                `).join("")}

            </div>

        `;
    }


    // =====================================
    // STEP 5 — REVIEW
    // =====================================

    function renderReview() {

        return `

            <h2>Review Your Profile</h2>

            <p class="onboarding-description">
                Everything looks good? Let's finish your profile.
            </p>

            <div class="review-profile">

                ${profile.image
                    ? `<img src="${escapeHTML(profile.image)}" alt="Your photo">`
                    : `<div style="width:120px;height:120px;border-radius:50%;background:#F6CDBD;display:grid;place-items:center;font-size:48px;font-weight:800;margin:0 auto;">${escapeHTML((profile.name || "C").charAt(0).toUpperCase())}</div><p class="auth-hint">Using initials — no photo yet.</p>`}

                <h3>${escapeHTML(profile.name)}</h3>

                <p>
                    ${escapeHTML(profile.age)}
                    ·
                    ${escapeHTML(profile.location)}
                </p>

                <p class="review-bio">
                    ${escapeHTML(profile.bio || "No bio added yet.")}
                </p>

                <div class="review-interests">

                    ${profile.interests.length

                        ? profile.interests.map(item => `
                            <span>${escapeHTML(item)}</span>
                        `).join("")

                        : "<span>No interests selected</span>"

                    }

                </div>

            </div>

        `;
    }


    // =====================================
    // CONTROLS
    // =====================================

    function initializeControls() {

        document.getElementById("onboarding-back")
            .addEventListener("click", () => {

                if (currentStep > 0) {

                    currentStep--;

                    render();

                }

            });


        document.getElementById("onboarding-next")
            .addEventListener("click", () => {

                if (!saveCurrentStep()) return;

                // Fix: require an explicit photo OR explicit initials.
                // No stock face is ever chosen for the user.
                if (currentStep === 1 && !profile.image && !profile.useInitials) {
                    alert("Upload a photo of yourself, or choose 'Use my initials instead'.");
                    return;
                }
                if (currentStep === 3 && profile.interests.length === 0) {
                    alert("Please choose at least 1 interest.");
                    return;
                }

                if (currentStep < 4) {

                    currentStep++;

                    render();

                } else {

                    finish();

                }

            });


        const photoInput = document.getElementById("onboarding-photo");
        if (photoInput) {
            photoInput.addEventListener("change", async () => {
                const file = photoInput.files && photoInput.files[0];
                if (!file) return;
                const status = document.getElementById("onboarding-photo-status");
                if (status) status.textContent = "Uploading…";
                try {
                    let url = "";
                    if (window.ChanceBackend && window.ChanceBackend.uploadProfilePhoto) {
                        const result = await window.ChanceBackend.uploadProfilePhoto(file);
                        url = result.url;
                    } else {
                        throw new Error("Photo upload is not available yet. Please refresh and try again.");
                    }
                    profile.image = url;
                    profile.useInitials = false;
                    render();
                } catch (error) {
                    if (status) status.textContent = error.message || "Photo upload failed.";
                    alert(error.message || "Photo upload failed.");
                }
            });
        }

        const initialsButton = document.getElementById("onboarding-use-initials");
        if (initialsButton) {
            initialsButton.addEventListener("click", () => {
                profile.image = "";
                profile.useInitials = true;
                render();
            });
        }


        document.querySelectorAll("[data-interest]")
            .forEach(button => {

                button.addEventListener("click", () => {

                    const interest = button.dataset.interest;

                    if (profile.interests.includes(interest)) {

                        profile.interests =
                            profile.interests.filter(item => item !== interest);

                    } else {

                        profile.interests.push(interest);

                    }

                    button.classList.toggle("selected");

                });

            });

    }


    // =====================================
    // SAVE STEP
    // =====================================

    function saveCurrentStep() {

        if (currentStep === 0) {

            const name =
                document.getElementById("onboarding-name").value.trim();

            if (!name) {

                alert("Please enter a display name.");

                return false;

            }

            profile.name = name;

            profile.age =
                document.getElementById("onboarding-age").value;

            if (!profile.age) {
                alert("Please select your age.");
                return false;
            }

            profile.location =
                document.getElementById("onboarding-location").value;

            if (!profile.location) {
                alert("Please select your location.");
                return false;
            }

        }


        if (currentStep === 2) {

            profile.bio =
                document.getElementById("onboarding-bio").value.trim();

        }

        return true;
    }


    // =====================================
    // FINISH
    // =====================================

    function finish() {

        // The authenticated profile is saved by the Supabase auth module.
        // Keep this module focused on collecting the onboarding information.
        if (typeof onComplete === "function") {
            onComplete({ ...profile, interests: [...profile.interests] });
        }

    }


    // =====================================
    // PUBLIC API
    // =====================================

    return {
        start
    };

})();