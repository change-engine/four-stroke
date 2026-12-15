# four-stroke

Simple Cloudflare Worker SSR SPA framework

## Installation

```bash
npm install four-stroke
```

## Cloudflare configuration

The Worker is configured in `cloudflare.config.ts`, which the Cloudflare Vite plugin, `cf` and the Vitest integration
read; the mode (`--mode`) picks the deployment. `type-check` and `lint` generate `Env` and the runtime types from it
with `cf workers types`, into `.cloudflare/types/index.d.ts`, so add that to the tsconfig's `types` and `.cloudflare`
to `.gitignore`.

`cloudflare.config.ts` imports the Worker's entry module (`import * as entrypoint from "./workers/app" with { type:
"cf-worker" }`), which types `exports` and `ctx.exports` from it, and `cf` infers `Env` from that config. So the type of
anything the entry module exports can't be inferred from code that reads `Env`: TypeScript reports the loop as
`'default' implicitly has type 'any'` (TS7022) or a type that `circularly references itself` (TS2615) in
`cloudflare.config.ts`. Export only what the runtime calls, with declared types, such as a handler declared as
`ExportedHandler<Env>`, and reach the Worker's own Durable Objects through `ctx.exports` rather than an `env` binding.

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
