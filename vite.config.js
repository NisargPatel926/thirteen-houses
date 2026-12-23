import { defineConfig } from "vite";

// relative asset paths, so the built game runs from any folder or host; two pages: the game and the region map
export default defineConfig({ base: "./", build: { rollupOptions: { input: { main: "index.html", region: "region.html" } } } });
