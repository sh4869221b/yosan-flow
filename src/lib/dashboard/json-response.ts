import { Effect } from "effect";
import { isReadonlyObject, isString } from "effect/Predicate";

export function readJsonEffect<T>(
  response: Response,
  fallback: string,
): Effect.Effect<T, string> {
  return Effect.tryPromise<T, string>({
    try: () => response.json(),
    catch: () => fallback,
  });
}

export function parseApiError(body: unknown, fallback: string) {
  const error =
    isReadonlyObject(body) && isReadonlyObject(body.error) ? body.error : null;
  return {
    code: isString(error?.code) ? error.code : null,
    message: isString(error?.message) ? error.message : fallback,
  };
}
