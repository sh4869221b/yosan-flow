import type { RequestHandler } from "@sveltejs/kit";

type RouteEvent = Parameters<RequestHandler>[0];

type RouteEventInput = Readonly<Pick<RouteEvent, "params" | "request">>;

export function createRouteEvent(input: RouteEventInput): RouteEvent {
  const span = {
    spanContext: () => ({ traceId: "", spanId: "", traceFlags: 0 }),
    setAttribute() {
      return span;
    },
    setAttributes() {
      return span;
    },
    addEvent() {
      return span;
    },
    setStatus() {
      return span;
    },
    updateName() {
      return span;
    },
    end() {},
    isRecording: () => false,
    recordException() {
      return span;
    },
    addLink() {
      return span;
    },
    addLinks() {
      return span;
    },
  } satisfies RouteEvent["tracing"]["root"];
  return {
    cookies: {
      parse: () => {
        throw new Error("Cookie parsing is not implemented by this fixture");
      },
      get: () => undefined,
      getAll: () => [],
      set: () => {},
      delete: () => {},
      serialize: (name, value) => `${name}=${encodeURIComponent(value)}`,
    },
    fetch,
    getClientAddress: () => "127.0.0.1",
    locals: {},
    params: input.params,
    platform: undefined,
    request: input.request,
    route: { id: null },
    setHeaders: () => {},
    url: new URL(input.request.url),
    isDataRequest: false,
    isSubRequest: false,
    tracing: { enabled: false, root: span, current: span },
    isRemoteRequest: false,
  } satisfies RouteEvent;
}

export function callRoute(handler: RequestHandler, input: RouteEventInput) {
  return handler(createRouteEvent(input));
}
