# four-stroke

Simple Cloudflare Worker SSR SPA framework

## Installation

```bash
npm install four-stroke
```

## Cloudflare configuration

The Cloudflare Vite plugin and `cf` read `cloudflare.config.ts`, while `wrangler types` and the Vitest integration read
`wrangler.jsonc`. To keep `wrangler.jsonc` the one source, `cloudflare.config.ts` builds its configuration from it:

```ts
import { wranglerConfig } from "four-stroke/cloudflare.config.mjs";

export default wranglerConfig(import.meta.dirname);
```

The mode (`--mode`) picks the `wrangler.jsonc` environment of that name, as `--env` did; any other mode gives the
top-level Worker.

## Deploy

`deploy <env> <version>` builds with `vite build --mode <env>`, deploys that build with `cf deploy`, uploading the
secrets it reads as JSON on stdin with the new version, and uploads the Worker's sourcemaps to a Sentry release. It needs `@sentry/cli` 4 or later and `SENTRY_AUTH_TOKEN`; the Sentry org and project are
`SENTRY_ORG` and `SENTRY_PROJECT`, or when unset the repository's owner (`GITHUB_REPOSITORY_OWNER`) and the
package's name. Turn on sourcemaps for the Worker's build only, as the client's would be served publicly:

```ts
export default defineConfig({
  environments: { ssr: { build: { sourcemap: true } } },
  // ...
});
```
