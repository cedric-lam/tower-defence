import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // The balance tests play whole games, which takes a few seconds each batch.
    testTimeout: 120_000,
  },
});
