import { sveltekit } from "@sveltejs/kit/vite";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

// Vitest stubs the Workers boundary. The deployment adapter would start a
// Wrangler platform proxy as soon as Vitest creates its server.
const createAdapter =
  process.env.VITEST === "true"
    ? undefined
    : (await import("@sveltejs/adapter-cloudflare")).default;

export default defineConfig(({ mode }) => ({
  environments: { ssr: { build: { sourcemap: mode === "production" } } },
  plugins: [
    tailwindcss(),
    sveltekit({
      adapter: createAdapter?.({
        persistState: {
          path: mode === "e2e" ? ".tmp-wrangler-state" : ".wrangler/state",
        },
      }),
      preprocess: vitePreprocess(),
      // Preserve the pre-migration background polling behavior.
      version: { pollInterval: 0 },
    }),
  ],
}));
