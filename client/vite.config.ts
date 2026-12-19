import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  server: {
    proxy: {
      "/api": `http://127.0.0.1:${process.env.PORT || loadEnv(mode, resolve(process.cwd(), ".."), "PORT").PORT || "4000"}`,
    },
  },
}));
