import { defineConfig, bindings, exports as workerExports } from "cf/config";
const name = "explain-chicago-walks";
export default defineConfig({
  worker: {
    name,
    entrypoint: "./src/worker.js",
    compatibilityDate: "2026-10-01",
    workersDev: true,
    exports: { WalkStore: workerExports.durableObject({ storage: "sqlite" }) },
    env: {
      STORE: bindings.durableObject({ worker: name, exportName: "WalkStore" }),
    },
  },
});
