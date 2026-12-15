#!/usr/bin/env node
"use strict";
import fs from "fs";
import { cmd } from "../src/cmd.mjs";

const isApp = fs.readdirSync(".").some((file) => file.startsWith("vite.config."));

// Env and the runtime types, which tsc and oxlint's type-aware rules read: cf generates them from cloudflare.config.ts,
// into .cloudflare, and they aren't committed.
if (fs.existsSync("cloudflare.config.ts")) {
  cmd("cf workers types");
}
if (isApp) {
  cmd("react-router typegen");
}
cmd("oxfmt --check");
cmd("oxlint --report-unused-disable-directives-severity=error");
