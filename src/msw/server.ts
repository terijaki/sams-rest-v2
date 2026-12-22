import { FetchInterceptor } from "@mswjs/interceptors/fetch/web";
import { defineNetwork, InterceptorSource } from "msw/experimental";
import { handlers } from "./handlers";

/**
 * Bun's native `fetch` does not go through Node `net.Socket`, so `msw/node`'s
 * `setupServer` never intercepts it. Use MSW 3 `defineNetwork` with the web
 * `FetchInterceptor` instead (prescribed for non-Node runtimes).
 */
export const server = defineNetwork({
  // Cast: FetchInterceptor's private fields do not structurally match MSW's Interceptor type across packages.
  sources: [
    new InterceptorSource({
      interceptors: [new FetchInterceptor() as never],
    }),
  ],
  handlers,
  onUnhandledFrame: "error",
  context: { quiet: true },
});
