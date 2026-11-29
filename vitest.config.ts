import { defineConfig } from "vitest/config";
import tsConfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [tsConfigPaths()],
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    restoreMocks: true,
    clearMocks: true,
    // Default 5s is too tight when the suite runs in parallel on a loaded
    // machine: the first metered DataForSEO / GSC case pays module-transform
    // cost and flakes even with the heavy SDK mocked. 15s keeps the signal
    // without hiding real hangs.
    testTimeout: 15_000,
  },
});
