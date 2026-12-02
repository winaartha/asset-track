/**
 * Process-wide singletons for the mobile data layer.
 *
 * Kept separate from the pure modules so `auth-store.ts`, `token-store.ts` and
 * `http.ts` stay importable from Node unit tests without touching Expo native
 * modules.
 */

import { appStorage } from "./storage.ts";
import { createTokenStore } from "./token-store.ts";

export const tokenStore = createTokenStore(appStorage);

