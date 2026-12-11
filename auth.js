// =====================================
// CHANCE — SUPABASE AUTHENTICATION
// =====================================

document.addEventListener("DOMContentLoaded", async () => {
    const app = document.querySelector(".app-container");
    if (!app) return;

    const supabase = window.ChanceSupabase;
    app.style.display = "none";

    const authScreen = document.createElement("div");
    authScreen.className = "auth-screen";
    document.body.appendChild(authScreen);

    let pendingFirstName = "";
    let sessionHandled = false;
    let recoveryMode = false;

    // Guarded entry into the app after sign-in, so a late session
    // arriving from an email link does not run the flow twice.
    async function handleSignedInSession() {
        if (sessionHandled) return;
        sessionHandled = true;
        await continueWithSignedInUser();
    }

    function getChanceLogo() {
        return `
            <div class="auth-logo">
                <svg viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                    <path d="M50 87 C39 78 12 59 12 37 C12 19 25 10 39 15 C45 17 49 22 50 28 C55 15 70 10 82 19 C99 33 86 58 50 87Z" stroke="#403832" stroke-width="5" stroke-linejoin="round"/>
                    <path d="M23 49 C31 35 42 35 50 49 C58 63 69 63 77 49 C69 35 58 35 50 49 C42 63 31 63 23 49Z" stroke="#C77E76" stroke-width="5" stroke-linecap="round"/>
                </svg>
                <span>Chance</span>
            </div>`;
    }

    function renderAuth(content, heading, description) {
        authScreen.innerHTML = `
            <div class="auth-container">
                <div class="auth-welcome">
                    ${getChanceLogo()}
                    <div class="auth-welcome-content"><h1>${heading}</h1><p>${description}</p></div>
                    <div class="auth-welcome-footer">Where connections become endless.</div>
                </div>
                <div class="auth-form-section">${content}</div>
            </div>`;
    }

    function showMessage(message, type = "info") {
        let box = authScreen.querySelector(".auth-status");
        if (!box) {
            box = document.createElement("div");
            box.className = "auth-status";
            const formSection = authScreen.querySelector(".auth-form-section");
            if (formSection) formSection.appendChild(box);
        }
        box.textContent = message;
        box.dataset.type = type;
        box.classList.add("show");
    }

    function clearMessage() {
        const box = authScreen.querySelector(".auth-status");
        if (box) box.classList.remove("show");
    }

    function setBusy(form, busy, buttonText = "Please wait...") {
        const button = form.querySelector('button[type="submit"]');
        if (!button) return;
        if (busy) {
            button.dataset.originalText = button.textContent;
            button.disabled = true;
            button.textContent = buttonText;
        } else {
            button.disabled = false;
            button.textContent = button.dataset.originalText || button.textContent;
        }
    }

    function showFieldError(input, message) {
        const error = document.getElementById(`${input.id}-error`);
        input.classList.add("input-invalid");
        input.setAttribute("aria-invalid", "true");
        if (error) { error.textContent = message; error.classList.add("show"); }
    }

    function clearFieldError(input) {
        const error = document.getElementById(`${input.id}-error`);
        input.classList.remove("input-invalid");
        input.removeAttribute("aria-invalid");
        if (error) { error.textContent = ""; error.classList.remove("show"); }
    }

    function addLiveValidation(form) {
        form.querySelectorAll("input").forEach(input => {
            input.addEventListener("input", () => { clearFieldError(input); clearMessage(); });
            input.addEventListener("change", () => clearFieldError(input));
        });
    }

    function validateEmail(input) {
        input.value = input.value.trim();
        if (!input.value) { showFieldError(input, "Email address is required."); return false; }
        if (!input.validity.valid) { showFieldError(input, "Please enter a valid email address."); return false; }
        clearFieldError(input);
        return true;
    }

    function validateRequiredText(input, label) {
        input.value = input.value.trim();
        if (!input.value) { showFieldError(input, `${label} is required.`); return false; }
        if (input.value.length < 2) { showFieldError(input, `${label} must contain at least 2 characters.`); return false; }
        clearFieldError(input);
        return true;
    }

    function validatePassword(input) {
        const value = input.value;
        if (value.length < 8) { showFieldError(input, "Password must be at least 8 characters long."); return false; }
        if (!/[A-Z]/.test(value) || !/[a-z]/.test(value) || !/[0-9]/.test(value)) {
            showFieldError(input, "Use uppercase, lowercase and at least one number."); return false;
        }
        clearFieldError(input);
        return true;
    }

    function initializePasswordToggles() {
        document.querySelectorAll("[data-toggle-password]").forEach(button => {
            button.addEventListener("click", () => {
                const input = document.getElementById(button.dataset.togglePassword);
                if (!input) return;
                const show = input.type === "password";
                input.type = show ? "text" : "password";
                button.textContent = show ? "Hide" : "Show";
                button.setAttribute("aria-label", show ? "Hide password" : "Show password");
            });
        });
    }

    function showWelcome() {
        renderAuth(`
            <div class="auth-form">
                <h2>Welcome to Chance</h2><p class="auth-description">Your next chapter starts here.</p>
                <div class="auth-welcome-buttons">
                    <button class="auth-primary-btn" id="welcome-signup" type="button">Get Started</button>
                    <button class="auth-secondary-btn" id="welcome-login" type="button">I Already Have an Account</button>
                </div>
                <p class="onboarding-note">Prototype · Use fictional test-account details only.</p>
            </div>`,
            "Where connections become endless.",
            "Explore the Chance prototype with a secure account experience.");
        document.getElementById("welcome-signup").addEventListener("click", showSignup);
        document.getElementById("welcome-login").addEventListener("click", showLogin);
    }

    function showLogin() {
        renderAuth(`
            <form class="auth-form" id="login-form" novalidate>
                <button type="button" class="auth-back auth-back-top" id="back-welcome">← Back to Welcome</button>
                <h2>Welcome Back</h2><p class="auth-description">Log in to your Chance prototype account.</p>
                <div class="auth-input-group"><label for="login-email">Email Address</label><input type="email" id="login-email" placeholder="you@example.com" autocomplete="email" required><p class="auth-error" id="login-email-error" aria-live="polite"></p></div>
                <div class="auth-input-group"><label for="login-password">Password</label><div class="auth-password-wrap"><input type="password" id="login-password" placeholder="Enter your password" autocomplete="current-password" required><button class="password-toggle" type="button" data-toggle-password="login-password" aria-label="Show password">Show</button></div><p class="auth-error" id="login-password-error" aria-live="polite"></p></div>
                <div class="remember-row"><label class="remember-label"><input type="checkbox" id="remember-me" checked> Remember Me</label><button type="button" class="auth-text-btn" id="forgot-password">Forgot Password?</button></div>
                <button type="submit" class="auth-primary-btn">Login</button>
                <div class="auth-switch">Don't have an account? <button type="button" id="go-signup">Sign Up</button></div>
            </form>`,
            "Good to see you again.", "Sign in using the email and password for your test account.");

        const form = document.getElementById("login-form");
        const email = document.getElementById("login-email");
        const password = document.getElementById("login-password");
        addLiveValidation(form);
        initializePasswordToggles();

        form.addEventListener("submit", async event => {
            event.preventDefault();
            if (!validateEmail(email)) return;
            if (!password.value) { showFieldError(password, "Password is required."); return; }
            clearFieldError(password);
            setBusy(form, true, "Logging in...");
            const { error } = await supabase.auth.signInWithPassword({ email: email.value, password: password.value });
            setBusy(form, false);
            if (error) { showMessage(getAuthError(error), "error"); return; }
            await handleSignedInSession();
        });

        document.getElementById("forgot-password").addEventListener("click", showForgotPassword);
        document.getElementById("go-signup").addEventListener("click", showSignup);
        document.getElementById("back-welcome").addEventListener("click", showWelcome);
    }

    function showSignup() {
        renderAuth(`
            <form class="auth-form" id="signup-form" novalidate>
                <button type="button" class="auth-back auth-back-top" id="back-welcome">← Back to Welcome</button>
                <h2>Create Account</h2><p class="auth-description">Create an account for testing the Chance prototype.</p>
                <div class="auth-input-group"><label for="signup-name">First Name</label><input type="text" id="signup-name" placeholder="Your first name" maxlength="40" autocomplete="given-name" required><p class="auth-error" id="signup-name-error" aria-live="polite"></p></div>
                <div class="auth-input-group"><label for="signup-email">Email Address</label><input type="email" id="signup-email" placeholder="you@example.com" autocomplete="email" required><p class="auth-error" id="signup-email-error" aria-live="polite"></p></div>
                <div class="auth-input-group"><label for="signup-password">Password</label><div class="auth-password-wrap"><input type="password" id="signup-password" placeholder="Create a password" autocomplete="new-password" required><button class="password-toggle" type="button" data-toggle-password="signup-password" aria-label="Show password">Show</button></div><p class="auth-hint">At least 8 characters, including uppercase, lowercase and a number.</p><p class="auth-error" id="signup-password-error" aria-live="polite"></p></div>
                <div class="auth-input-group"><label for="confirm-password">Confirm Password</label><div class="auth-password-wrap"><input type="password" id="confirm-password" placeholder="Confirm your password" autocomplete="new-password" required><button class="password-toggle" type="button" data-toggle-password="confirm-password" aria-label="Show password">Show</button></div><p class="auth-error" id="confirm-password-error" aria-live="polite"></p></div>
                <button type="submit" class="auth-primary-btn">Create Account</button>
                <div class="auth-switch">Already have an account? <button type="button" id="go-login">Login</button></div>
            </form>`,
            "Every connection has a beginning.", "Set up a secure account for this prototype.");

        const form = document.getElementById("signup-form");
        const name = document.getElementById("signup-name");
        const email = document.getElementById("signup-email");
        const password = document.getElementById("signup-password");
        const confirm = document.getElementById("confirm-password");
        addLiveValidation(form);
        initializePasswordToggles();
        confirm.addEventListener("input", () => {
            if (confirm.value && confirm.value !== password.value) showFieldError(confirm, "Passwords do not match.");
            else clearFieldError(confirm);
        });

        form.addEventListener("submit", async event => {
            event.preventDefault();
            const valid = validateRequiredText(name, "First name") && validateEmail(email) && validatePassword(password);
            if (!valid) return;
            if (!confirm.value || confirm.value !== password.value) { showFieldError(confirm, "Passwords do not match."); return; }
            clearFieldError(confirm);
            pendingFirstName = name.value;
            setBusy(form, true, "Creating account...");
            const { data, error } = await supabase.auth.signUp({
                email: email.value,
                password: password.value,
                options: {
                    data: { first_name: name.value },
                    // Return the confirmation flow to the page currently running Chance.
                    emailRedirectTo: window.location.origin + window.location.pathname
                }
            });
            setBusy(form, false);
            if (error) { showMessage(getAuthError(error), "error"); return; }

            // Supabase returns no session when email confirmation is required.
            if (!data.session) {
                showMessage("Account created. Please check your email and confirm your address. After confirmation, return here and log in to continue setting up your demo profile.", "success");
                const signupButton = form.querySelector('button[type="submit"]');
                signupButton.disabled = true;
                signupButton.textContent = "Confirmation email sent";
                return;
            }
            await handleSignedInSession();
        });

        document.getElementById("go-login").addEventListener("click", showLogin);
        document.getElementById("back-welcome").addEventListener("click", showWelcome);
    }

    function showForgotPassword() {
        renderAuth(`
            <form class="auth-form" id="forgot-password-form" novalidate>
                <button type="button" class="auth-back auth-back-top" id="back-to-login">← Back to Login</button>
                <h2>Reset Password</h2><p class="auth-description">Enter your account email. Supabase will send a reset link.</p>
                <div class="auth-input-group"><label for="reset-email">Email Address</label><input type="email" id="reset-email" placeholder="you@example.com" autocomplete="email" required><p class="auth-error" id="reset-email-error" aria-live="polite"></p></div>
                <button type="submit" class="auth-primary-btn">Send Reset Link</button>
            </form>`, "A fresh start is always possible.", "We will send a password reset link to your email address.");
        const form = document.getElementById("forgot-password-form");
        const email = document.getElementById("reset-email");
        addLiveValidation(form);
        form.addEventListener("submit", async event => {
            event.preventDefault();
            if (!validateEmail(email)) return;
            setBusy(form, true, "Sending...");
            const { error } = await supabase.auth.resetPasswordForEmail(email.value, { redirectTo: window.location.origin + window.location.pathname });
            setBusy(form, false);
            if (error) showMessage(getAuthError(error), "error");
            else showMessage("If an account exists for this address, a password reset email has been sent.", "success");
        });
        document.getElementById("back-to-login").addEventListener("click", showLogin);
    }

    // Fix #2: password-recovery flow.
    // Supabase fires PASSWORD_RECOVERY when a user returns from a
    // reset link. Show a real "set a new password" form instead of
    // silently logging them into the app with the recovery session.
    function showUpdatePassword() {
        recoveryMode = true;
        renderAuth(`
            <form class="auth-form" id="update-password-form" novalidate>
                <button type="button" class="auth-back auth-back-top" id="back-to-login-from-recovery">← Back to Login</button>
                <h2>Set a New Password</h2><p class="auth-description">Choose a new password for your Chance account.</p>
                <div class="auth-input-group"><label for="new-password">New Password</label><div class="auth-password-wrap"><input type="password" id="new-password" placeholder="Create a new password" autocomplete="new-password" required><button class="password-toggle" type="button" data-toggle-password="new-password" aria-label="Show password">Show</button></div><p class="auth-hint">At least 8 characters, including uppercase, lowercase and a number.</p><p class="auth-error" id="new-password-error" aria-live="polite"></p></div>
                <div class="auth-input-group"><label for="confirm-new-password">Confirm New Password</label><div class="auth-password-wrap"><input type="password" id="confirm-new-password" placeholder="Confirm your new password" autocomplete="new-password" required><button class="password-toggle" type="button" data-toggle-password="confirm-new-password" aria-label="Show password">Show</button></div><p class="auth-error" id="confirm-new-password-error" aria-live="polite"></p></div>
                <button type="submit" class="auth-primary-btn">Update Password</button>
            </form>`,
            "A fresh start is always possible.", "Set a new password to continue.");
        const form = document.getElementById("update-password-form");
        const password = document.getElementById("new-password");
        const confirm = document.getElementById("confirm-new-password");
        addLiveValidation(form);
        initializePasswordToggles();
        form.addEventListener("submit", async event => {
            event.preventDefault();
            if (!validatePassword(password)) return;
            if (!confirm.value || confirm.value !== password.value) { showFieldError(confirm, "Passwords do not match."); return; }
            clearFieldError(confirm);
            setBusy(form, true, "Updating...");
            const { error } = await supabase.auth.updateUser({ password: password.value });
            setBusy(form, false);
            if (error) { showMessage(getAuthError(error), "error"); return; }
            showMessage("Password updated. You are now signed in.", "success");
            recoveryMode = false;
            sessionHandled = false;
            await handleSignedInSession();
        });
        document.getElementById("back-to-login-from-recovery").addEventListener("click", () => { recoveryMode = false; showLogin(); });
    }

    function getAuthError(error) {
        const message = (error && error.message) || "Something went wrong. Please try again.";
        if (/invalid login credentials/i.test(message)) return "Email or password is incorrect. Please try again.";
        if (/email not confirmed/i.test(message)) return "Please confirm your email address before logging in.";
        if (/user already registered/i.test(message)) return "An account with this email already exists. Please log in instead.";
        return message;
    }

    async function continueWithSignedInUser() {
        const { data: userData, error: userError } = await supabase.auth.getUser();
        if (userError || !userData.user) { showMessage("We could not load your account. Please log in again.", "error"); return; }

        const user = userData.user;
        const { data: profile, error } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
        if (error) { showMessage(`Could not load your profile: ${error.message}`, "error"); return; }

        if (!profile || profile.age === null || profile.age === undefined) {
            const firstName = (profile && profile.first_name) || user.user_metadata?.first_name || pendingFirstName || "Chance User";
            window.ChanceOnboarding.start(firstName, authScreen, async completedProfile => {
                // Fix #3: use upsert, not update. A newly signed-up user
                // may not have a profiles row yet, and update() on a
                // missing row silently affects 0 rows, so onboarding
                // would loop forever after reload.
                const { error: saveError } = await supabase.from("profiles").upsert({
                    id: user.id,
                    first_name: completedProfile.name,
                    age: Number(completedProfile.age),
                    location: completedProfile.location,
                    avatar_url: completedProfile.image || null,
                    bio: completedProfile.bio,
                    interests: completedProfile.interests
                }, { onConflict: "id" });
                if (saveError) { showMessage(`Profile could not be saved: ${saveError.message}`, "error"); return; }
                localStorage.setItem("chanceUser", JSON.stringify(completedProfile));
                localStorage.setItem("chanceOnboardingComplete", "true");
                location.reload();
            });
            return;
        }

        const cachedProfile = {
            name: profile.first_name || user.user_metadata?.first_name || "Chance User",
            age: String(profile.age),
            location: profile.location || "Warsaw, Poland",
            image: profile.avatar_url || "",
            bio: profile.bio || "",
            interests: Array.isArray(profile.interests) ? profile.interests : []
        };
        localStorage.setItem("chanceUser", JSON.stringify(cachedProfile));
        localStorage.setItem("chanceOnboardingComplete", "true");
        authScreen.remove();
        app.style.display = "";
        document.dispatchEvent(new CustomEvent("chance:authenticated", { detail: { user, profile: cachedProfile } }));
    }

    // Supabase is initialized before this file. Never fall back to demo/local auth.
    if (!supabase) {
        showWelcome();
        showMessage("The secure authentication service did not initialize. Check your internet connection and refresh the page.", "error");
        return;
    }

    // Fix #1: listen for auth state changes instead of relying on a
    // single getSession() at load. Email confirmation / reset links
    // can arrive after that first check, when Supabase finishes
    // exchanging the code/token in the URL for a session.
    supabase.auth.onAuthStateChange(async (event, session) => {
        if (event === "PASSWORD_RECOVERY") { sessionHandled = false; showUpdatePassword(); return; }
        if (event === "SIGNED_IN" && session && !recoveryMode) { await handleSignedInSession(); }
        if (event === "SIGNED_OUT") { sessionHandled = false; recoveryMode = false; }
    });

    // Also re-check when supabase.js reports its own session check is done.
    window.addEventListener("chance:supabase-ready", async () => {
        if (recoveryMode) return;
        const { data } = await supabase.auth.getSession();
        if (data?.session) await handleSignedInSession();
    });

    // PKCE email links return with ?code=... — exchange it explicitly
    // if present, then clean the URL so a reload does not re-exchange it.
    try {
        const params = new URLSearchParams(window.location.search);
        if (params.has("code")) {
            const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(window.location.search);
            if (exchangeError) console.warn("Chance code exchange:", exchangeError.message);
            const cleanUrl = window.location.origin + window.location.pathname + window.location.hash;
            window.history.replaceState(null, "", cleanUrl);
        }
    } catch (exchangeError) {
        console.warn("Chance code exchange failed:", exchangeError);
    }

    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) console.error("Chance session check failed:", sessionError);
    if (sessionData?.session && !recoveryMode) await handleSignedInSession();
    else if (!recoveryMode) showWelcome();
});
