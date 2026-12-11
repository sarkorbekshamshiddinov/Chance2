// =====================================
// CHANCE — PHASE 1 BACKEND HELPERS
// Uses only the publishable key / logged-in user.
// Never put a service_role key in frontend code.
// =====================================

window.ChanceBackend = (() => {
    "use strict";

    const BUCKET = "profile-photos";
    const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB
    const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

    function getClient() {
        const client = window.ChanceSupabase;
        if (!client) throw new Error("Supabase is not initialised yet.");
        return client;
    }

    async function getUserId() {
        const { data, error } = await getClient().auth.getUser();
        if (error || !data.user) throw new Error("You are not signed in.");
        return data.user.id;
    }

    async function saveProfile(fields) {
        const userId = await getUserId();
        const { error } = await getClient()
            .from("profiles")
            .upsert({ id: userId, ...fields }, { onConflict: "id" });
        if (error) throw error;
        return true;
    }

    async function setVisibility(isVisible) {
        return saveProfile({ is_visible: !!isVisible });
    }

    async function uploadProfilePhoto(file) {
        if (!file) throw new Error("Choose a photo first.");
        if (!ALLOWED_TYPES.includes(file.type)) {
            throw new Error("Photo must be JPEG, PNG or WebP.");
        }
        if (file.size > MAX_PHOTO_BYTES) {
            throw new Error("Photo must be 5 MB or smaller.");
        }

        const client = getClient();
        const userId = await getUserId();
        const ext = file.name.split(".").pop().toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
        const path = `${userId}/${crypto.randomUUID()}.${ext}`;

        const { error: uploadError } = await client.storage
            .from(BUCKET)
            .upload(path, file, { contentType: file.type, upsert: false });
        if (uploadError) throw uploadError;

        const { data: urlData } = client.storage.from(BUCKET).getPublicUrl(path);

        // Is this the user's first photo? Then make it the avatar.
        const { data: existing } = await client
            .from("profile_photos")
            .select("id")
            .eq("user_id", userId)
            .limit(1);
        const isPrimary = !existing || existing.length === 0;

        const { error: rowError } = await client.from("profile_photos").insert({
            user_id: userId,
            storage_path: path,
            url: urlData.publicUrl,
            position: 0,
            is_primary: isPrimary,
        });
        if (rowError) throw rowError;

        if (isPrimary) {
            await saveProfile({ avatar_url: urlData.publicUrl });
        }

        return { path, url: urlData.publicUrl, is_primary: isPrimary };
    }

    // Wipes app data (profiles, photos, likes, matches, messages).
    // Deleting the auth.users row itself needs a server-side
    // Edge Function with the service_role key — see SETUP.md.
    async function deleteMyData() {
        const { error } = await getClient().rpc("delete_my_account_data");
        if (error) throw error;
        await getClient().auth.signOut();
        localStorage.removeItem("chanceSettings");
        localStorage.removeItem("chanceUser");
        localStorage.removeItem("chanceOnboardingComplete");
        location.reload();
    }

    return { saveProfile, setVisibility, uploadProfilePhoto, deleteMyData };
})();
