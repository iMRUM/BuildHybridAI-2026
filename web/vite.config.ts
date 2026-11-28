import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { demoClips } from "./vite/demoClips.ts";

export default defineConfig({
  plugins: [react(), demoClips()],
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test-setup.ts"],
  },
});
