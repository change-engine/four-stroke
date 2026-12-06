/**
 * Whether a thrown error means "the data could not be reached", as opposed to
 * anything the app itself got wrong, so a screen can say the session may have
 * expired or a service is briefly unavailable rather than "an unexpected error
 * occurred".
 *
 * Three shapes reach us, so all are matched:
 *
 * - a PostgREST-shaped error with code `401`, which is the auth service worker
 *   answering plainly that the session has expired and could not be refreshed;
 * - a `TypeError` from `fetch` itself, which is what an older worker build
 *   produces once it gives up, and what a service that is down produces still
 *   ("Failed to fetch" in Chrome, "NetworkError when attempting to fetch" in
 *   Firefox, "Load failed" in Safari);
 * - a PostgREST error carrying a 5xx code, which is what the worker returns while
 *   it still has a response to give.
 *
 * Deliberately not done by reading the token to see whether it has expired: the
 * message says a session *may* have expired, because from the browser's side that
 * and a service being briefly unavailable are the same event.
 */
export function isDataUnreachable(error: unknown): boolean {
  if (error instanceof TypeError) return /fetch|load failed/iu.test(error.message);

  // PostgrestError is a plain object at runtime, so this is a shape check rather
  // Than an instanceof. A 5xx code means the request reached something that could
  // Not answer it, and 401 is the service worker's "no session to attach". Any
  // Other 4xx is the app's own fault and must not be excused here.
  if (typeof error === "object" && error !== null && "code" in error) {
    const { code } = error;
    return typeof code === "string" && (code === "401" || /^5\d\d$/u.test(code));
  }

  return false;
}
