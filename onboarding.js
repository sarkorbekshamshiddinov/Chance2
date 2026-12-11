// =====================================
// CHANCE — ONBOARDING MODULE
// =====================================

window.ChanceOnboarding = (() => {

    const avatars = [
        {
            id: "avatar1",
            image: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300"
        },
        {
            id: "avatar2",
            image: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=300"
        },
        {
            id: "avatar3",
            image: "https://images.unsplash.com/photo-1531123897727-8f129e1688ce?w=300"
        },
        {
            id: "avatar4",
            image: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=300"
        }
    ];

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
        "Avatar",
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

        profile = {
            name: userName,
            age: "18",
            location: "Warsaw, Poland",
            image: avatars[0].image,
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

            <h2>Choose Your Avatar</h2>

            <p class="onboarding-description">
                Select one of the fictional demo avatars.
            </p>

            <div class="avatar-grid">

                ${avatars.map(avatar => `

                    <button
                        type="button"
                        class="avatar-option ${profile.image === avatar.image ? "selected" : ""}"
                        data-avatar="${avatar.id}">

                        <img
                            src="${avatar.image}"
                            alt="Demo avatar">

                    </button>

                `).join("")}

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

                <img
                    src="${profile.image}"
                    alt="Selected demo avatar">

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

                if (currentStep < 4) {

                    currentStep++;

                    render();

                } else {

                    finish();

                }

            });


        document.querySelectorAll("[data-avatar]")
            .forEach(button => {

                button.addEventListener("click", () => {

                    const selected = avatars.find(
                        avatar => avatar.id === button.dataset.avatar
                    );

                    if (!selected) return;

                    profile.image = selected.image;

                    render();

                });

            });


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

            profile.location =
                document.getElementById("onboarding-location").value;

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