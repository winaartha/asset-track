/**
 * Auth API calls plus the session hand-off.
 *
 * Screens only deal with `ApiError` and the `authStore`; the mapping from the
 * generated `UserProfile` DTO to the app `Session` lives here so login/register
 * (and later `/me`) stay consistent.
 */

import { authStore } from "@/store/auth";

import { api, type LoginRequest, type RegisterRequest, type ResetPasswordRequest } from "./api";
import { sessionFromProfile } from "./session";

export async function signInWithPassword(input: LoginRequest): Promise<void> {
  const result = await api.auth.login(input);

  await authStore.getState().signIn(sessionFromProfile(result.user), {
    accessToken: result.access_token,
    refreshToken: result.refresh_token,
  });
}

export function registerCompany(input: RegisterRequest) {
  return api.auth.register(input);
}

export function requestEmailVerification(token: string) {
  return api.auth.verifyEmail({ token });
}

export function requestPasswordReset(email: string) {
  return api.auth.forgotPassword({ email });
}

export function resetPassword(input: ResetPasswordRequest) {
  return api.auth.resetPassword(input);
}
