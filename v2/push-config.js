"use strict";
/* Chance push config — PUBLIC key only.
   Paste the VAPID *public* key here after generating a key pair
   (see NOTIFICATIONS.md). The VAPID private key is a secret: it lives
   only in Supabase Edge Function secrets, never in this repo. */
window.CHANCE_PUSH_CONFIG = {
  vapidPublicKey: "", // <-- paste VAPID public key (base64url) here
};
