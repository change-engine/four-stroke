import { defineConfig } from "cf/config";
import * as entrypoint from "./src/fake" with { type: "cf-worker" };

// This repo's fixture Worker, from which cf workers types generates the runtime types four-stroke is checked against.
export default defineConfig({
  worker: {
    name: "four-stroke",
    compatibilityDate: "2026-11-27",
    compatibilityFlags: ["disable_nodejs_fs_module", "webcrypto_modern_algorithms"],
    entrypoint,
  },
});
