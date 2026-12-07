# four-stroke

Simple Cloudflare Worker SSR SPA framework

## Installation

```bash
npm install four-stroke
```

## Deploy

`deploy <env> <version>` builds with `vite build`, deploys with `wrangler deploy` and uploads the Worker's sourcemaps
to a Sentry release. It needs `@sentry/cli` 4 or later and `SENTRY_AUTH_TOKEN`; the Sentry org and project are
`SENTRY_ORG` and `SENTRY_PROJECT`, or when unset the repository's owner (`GITHUB_REPOSITORY_OWNER`) and the
package's name. Turn on sourcemaps for the Worker's build only, as the client's would be served publicly:

```ts
export default defineConfig({
  environments: { ssr: { build: { sourcemap: true } } },
  // ...
});
```
