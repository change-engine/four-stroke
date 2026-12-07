#!/usr/bin/env node
"use strict";
import fs from "fs";
import path from "path";
import { cmd } from "../src/cmd.mjs";

const env = process.argv[2];
const release = process.argv[3];
// The app's Sentry project has its package's name. The working directory usually has it too, but not on every
// runner: Forgejo's host executor runs jobs in hostexecutor/.
const project = JSON.parse(fs.readFileSync("package.json", "utf8")).name;

// The sentry CLI (v4) takes the org and project from SENTRY_ORG and SENTRY_PROJECT: `sourcemap upload` has no flags
// for them. Unless set, they are the repository's owner and the package's name.
const owner = process.env.GITHUB_REPOSITORY_OWNER;
if (owner) process.env.SENTRY_ORG ??= owner;
process.env.SENTRY_PROJECT ??= project;

fs.writeFileSync("src/release.ts", `export default "${release}";`);

cmd(`wrangler secret bulk /dev/stdin --env ${env}`);

cmd(`sentry release create ${release} --finalize`);

// Tries the Sentry repository integration first, then falls back to the local git history.
cmd(`sentry release set-commits ${release}`);

cmd(`vite build`);
cmd(`wrangler deploy --env ${env} --outdir dist`);

// Wrangler deploys the Worker that vite built as it is, but doesn't copy its sourcemaps to dist, so upload from the
// build. The Cloudflare vite plugin points wrangler at that build's config.
const redirect = ".wrangler/deploy/config.json";
const { configPath } = JSON.parse(fs.readFileSync(redirect, "utf8"));
const build = path.relative(".", path.dirname(path.resolve(path.dirname(redirect), configPath)));

// --no-rewrite: the files are already deployed, so injecting debug IDs now would make the uploaded files differ
// from the deployed ones. --no-wait: don't fail a deploy that has already gone out on Sentry's processing.
cmd(`sentry sourcemap upload --release ${release} --no-rewrite --no-wait ${build}`);
