import { isAuthError, isAuthSessionMissingError, type AuthError } from "@supabase/supabase-js";

export function isMissingSession(error: AuthError | null): boolean {
  return (
    error === null ||
    isAuthSessionMissingError(error) ||
    (isAuthError(error) &&
      error.status !== undefined &&
      [400, 401, 403].includes(error.status))
  );
}
