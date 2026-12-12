# Application logs and spans

- In `schema.ts`, construct events from validated own fields. Drop invalid events and extra fields. Normalize unknown error codes only in telemetry. Keep the API status and body unchanged.
- In `mutation-response.ts`, log once after constructing the response. A sink failure must not trigger a second response or event. If initialization fails, preserve the original exception. Keep GETs free of mutation events.
- In `tracing.ts`, evaluate attributes only for sampled spans. Allow only the matching `app.operation` and an optional `app.route` template. Execute work once even when tracing is disabled.
- In `tracing-effect.ts`, start the span when the Effect runs and wait for finalizers on interruption. Preserve typed errors and defects.

Use `tests/unit/observability-*` for sanitization and lifecycle behavior and `tests/integration/api/observability-*` for request events and span nesting.
