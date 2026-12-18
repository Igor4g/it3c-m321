import { defineConfig } from "@playwright/test";

// Die Tests erreichen den Gateway intern, wie ein Browser über denselben Ursprung.
export default defineConfig({
    testDir: "./tests",
    workers: 2,
    use: { baseURL: "http://gateway:8080", viewport: { width: 380, height: 720 } }
});
