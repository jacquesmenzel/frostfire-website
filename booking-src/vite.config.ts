import tailwind from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
// Built into /book-app on the site. book.html (beside this folder) loads the two files by a version number.
export default defineConfig({ plugins: [react(), tailwind()], publicDir: false, build: { outDir: "../book-app", emptyOutDir: true, rollupOptions: { input: "src/main.tsx", output: { entryFileNames: "book.js", assetFileNames: "book[extname]", inlineDynamicImports: true } } } });
