import { bindings, defineConfig, triggers } from "cf/config";
import fs from "node:fs";
import path from "node:path";

/**
 * The Cloudflare Vite plugin (2.0 and later) and `cf` read only `cloudflare.config.ts`, while `wrangler types` and the
 * Vitest integration still read `wrangler.jsonc`. An app's `cloudflare.config.ts` re-exports this, so both are built
 * from the one `wrangler.jsonc`:
 *
 * ```ts
 * export default wranglerConfig(import.meta.dirname);
 * ```
 *
 * The mode, set with `--mode`, picks the Wrangler environment of that name, as `wrangler --env` did. Any other mode,
 * such as Vite's `development`, gives the top-level Worker. Keys an environment leaves out are inherited as Wrangler
 * inherits them, and a key this doesn't translate fails loudly rather than being dropped.
 */

/** @typedef {Record<string, any>} Wrangler */

// Wrangler's own tooling settings, which have no counterpart in the Worker's configuration.
const TOOLING = new Set(["$schema", "dev", "send_metrics", "env"]);

// Keys an environment takes from the top level when it leaves them out. The rest, the bindings, it never does.
const INHERITED = new Set([
  "account_id",
  "cache",
  "compatibility_date",
  "compatibility_flags",
  "logpush",
  "main",
  "routes",
]);

const KNOWN = new Set([
  ...TOOLING,
  ...INHERITED,
  "name",
  "vars",
  "secrets",
  "services",
  "kv_namespaces",
  "r2_buckets",
  "d1_databases",
  "tail_consumers",
]);

/**
 * @param {Wrangler} top
 * @param {string | undefined} mode
 * @returns {Wrangler}
 */
const resolveEnv = (top, mode) => {
  const env = mode === undefined ? undefined : top.env?.[mode];
  if (env === undefined) return top;
  /** @type {Wrangler} */
  const resolved = { name: `${top.name}-${mode}` };
  for (const key of INHERITED) {
    if (key in top) resolved[key] = top[key];
  }
  return { ...resolved, ...env };
};

/**
 * @param {Wrangler} config
 * @param {string} where
 */
const checkKeys = (config, where) => {
  const unknown = Object.keys(config).filter((key) => !KNOWN.has(key));
  if (unknown.length > 0) {
    throw new Error(
      `four-stroke's cloudflare.config.mjs can't translate ${unknown.join(", ")} in ${where} of wrangler.jsonc`,
    );
  }
};

/**
 * @param {Wrangler} config
 * @returns {NonNullable<import("cf/config").WorkerConfig["env"]>}
 */
const toBindings = (config) => ({
  ...Object.fromEntries(
    Object.entries(config.vars ?? {}).map(([name, value]) => [
      name,
      typeof value === "string" ? bindings.text(value) : bindings.json(value),
    ]),
  ),
  ...Object.fromEntries(
    (config.secrets?.required ?? []).map((/** @type {string} */ name) => [name, bindings.secret()]),
  ),
  ...Object.fromEntries(
    (config.services ?? []).map((/** @type {Wrangler} */ service) => [
      service.binding,
      bindings.worker({
        worker: service.service,
        ...(service.entrypoint === undefined ? {} : { exportName: service.entrypoint }),
      }),
    ]),
  ),
  ...Object.fromEntries(
    (config.kv_namespaces ?? []).map((/** @type {Wrangler} */ kv) => [
      kv.binding,
      bindings.kv({ id: kv.id }),
    ]),
  ),
  ...Object.fromEntries(
    (config.r2_buckets ?? []).map((/** @type {Wrangler} */ r2) => [
      r2.binding,
      bindings.r2({ name: r2.bucket_name }),
    ]),
  ),
  ...Object.fromEntries(
    (config.d1_databases ?? []).map((/** @type {Wrangler} */ d1) => [
      d1.binding,
      bindings.d1({ id: d1.database_id, name: d1.database_name }),
    ]),
  ),
});

/**
 * @param {Wrangler} config
 */
const toWorker = (config) => ({
  name: config.name,
  compatibilityDate: config.compatibility_date,
  ...(config.compatibility_flags === undefined
    ? {}
    : { compatibilityFlags: config.compatibility_flags }),
  entrypoint: config.main,
  ...(config.logpush === undefined ? {} : { logpush: config.logpush }),
  ...(config.cache === undefined ? {} : { cache: config.cache }),
  ...(config.routes === undefined
    ? {}
    : {
        triggers: config.routes.map((/** @type {Wrangler} */ route) =>
          triggers.fetch({ pattern: route.pattern, zone: route.zone_name }),
        ),
      }),
  ...(config.tail_consumers === undefined || config.tail_consumers.length === 0
    ? {}
    : {
        tailConsumers: config.tail_consumers.map((/** @type {Wrangler} */ tail) => ({
          worker: tail.service,
        })),
      }),
  env: toBindings(config),
});

/**
 * The `cloudflare.config.ts` configuration for the `wrangler.jsonc` in `root`.
 *
 * @param {string} root The app's directory: pass `import.meta.dirname`.
 */
export const wranglerConfig = (root) =>
  defineConfig((ctx) => {
    /** @type {Wrangler} */
    const top = JSON.parse(fs.readFileSync(path.join(root, "wrangler.jsonc"), "utf8"));
    checkKeys(top, "the top level");
    for (const [name, env] of Object.entries(top.env ?? {})) checkKeys(env, `env.${name}`);

    const config = resolveEnv(top, ctx.mode);
    return {
      ...(config.account_id === undefined ? {} : { accountId: config.account_id }),
      worker: toWorker(config),
    };
  });
