#!/usr/bin/env node
"use strict";
import fs from "fs";
import os from "os";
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

// The secrets arrive as JSON on stdin and go up with the Worker's version, so a deploy never runs with the last
// version's secrets. The runners are self-hosted, so the file goes however the deploy ends: cmd exits the process on
// a failed command, which skips a finally block but not an exit handler.
const secretsDir = fs.mkdtempSync(path.join(os.tmpdir(), "four-stroke-"));
process.on("exit", () => fs.rmSync(secretsDir, { recursive: true, force: true }));
const secrets = path.join(secretsDir, "secrets.json");
fs.writeFileSync(secrets, fs.readFileSync(0), { mode: 0o600 });

cmd(`sentry release create ${release} --finalize`);

// Tries the Sentry repository integration first, then falls back to the local git history.
cmd(`sentry release set-commits ${release}`);

// The mode picks the Worker from cloudflare.config.ts, as --env picked it from wrangler.jsonc: without it vite builds
// in "production" and gets the local Worker.
cmd(`vite build --mode ${env}`);
cmd(`cf deploy --prebuilt --mode ${env} --secrets-file ${secrets}`);

// The Worker cf deploys is the one vite built, as it is, so upload the sourcemaps from that build. --no-rewrite: the files
// are already deployed, so injecting debug IDs now would make the uploaded files differ from the deployed ones.
// --no-wait: don't fail a deploy that has already gone out on Sentry's processing.
cmd(
  `sentry sourcemap upload --release ${release} --no-rewrite --no-wait .cloudflare/output/v1/workers/default/bundle`,
);
