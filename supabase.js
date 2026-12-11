// =====================================
// CHANCE — SUPABASE CLIENT
// Frontend client configuration
// =====================================

(() => {
    "use strict";

    const SUPABASE_URL = "https://denkrcmpwsleqvxkqoog.supabase.co";
    const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_ZEkjRRrTvWLKOlVNOfDHlA_PfHOL8nh";

    if (!window.supabase || typeof window.supabase.createClient !== "function") {
        console.error(
            "Chance: Supabase SDK did not load. Check the CDN script and internet connection."
        );
        window.ChanceSupabase = null;
        window.dispatchEvent(new CustomEvent("chance:supabase-error", {
            detail: { message: "Supabase SDK failed to load." }
        }));
        return;
    }

    try {
        const client = window.supabase.createClient(
            SUPABASE_URL,
            SUPABASE_PUBLISHABLE_KEY,
            {
                auth: {
                    autoRefreshToken: true,
                    persistSession: true,
                    detectSessionInUrl: true,
                    storage: window.localStorage
                }
            }
        );

        // Shared client used by Chance modules.
        window.ChanceSupabase = client;

        // Confirm that the client initializes and can read the current session.
        client.auth.getSession()
            .then(({ error }) => {
                if (error) throw error;
                console.info("Chance: Supabase client initialized successfully.");
                window.dispatchEvent(new CustomEvent("chance:supabase-ready"));
            })
            .catch(error => {
                console.error("Chance: Supabase initialization check failed.", error);
                window.dispatchEvent(new CustomEvent("chance:supabase-error", {
                    detail: { message: error.message || "Supabase connection check failed." }
                }));
            });
    } catch (error) {
        console.error("Chance: Could not initialize Supabase.", error);
        window.ChanceSupabase = null;
        window.dispatchEvent(new CustomEvent("chance:supabase-error", {
            detail: { message: error.message || "Supabase client initialization failed." }
        }));
    }
})();
