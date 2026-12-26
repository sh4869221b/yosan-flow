import { Effect } from "effect";
import { parseApiError, readJsonEffect } from "#lib/dashboard/json-response.ts";

function requestJsonEffect<T>(
  url: string,
  init: RequestInit | undefined,
  fallbackError: string,
  noContent?: () => T,
): Effect.Effect<T, string> {
  return Effect.gen(function* () {
    const response = yield* Effect.tryPromise({
      try: () => fetch(url, { ...init, cache: "no-store" }),
      catch: () => fallbackError,
    });
    if (response.status === 204 && noContent) return noContent();
    const body = yield* readJsonEffect<T>(response, fallbackError);
    if (!response.ok)
      return yield* Effect.fail(parseApiError(body, fallbackError).message);
    return body;
  });
}

export function fetchJsonEffect<T>(
  url: string,
  init: RequestInit | undefined,
  fallbackError: string,
  noContent?: () => T,
): Effect.Effect<T, string> {
  return Effect.suspend(() => {
    const method = init?.method?.toUpperCase() ?? "GET";
    // Read fibers can lose a modal-session race; mutations may still commit
    // after interruption and retain their existing caller-owned cancellation.
    if (method !== "GET" && method !== "HEAD") {
      return requestJsonEffect<T>(url, init, fallbackError, noContent);
    }

    const controller = new AbortController();
    const callerSignal = init?.signal;
    const abortFromCaller = () => controller.abort(callerSignal?.reason);
    if (callerSignal?.aborted) abortFromCaller();
    else
      callerSignal?.addEventListener("abort", abortFromCaller, { once: true });

    return requestJsonEffect<T>(
      url,
      { ...init, signal: controller.signal },
      fallbackError,
    ).pipe(
      Effect.onInterrupt(() => Effect.sync(() => controller.abort())),
      Effect.ensuring(
        Effect.sync(() =>
          callerSignal?.removeEventListener("abort", abortFromCaller),
        ),
      ),
    );
  });
}
