import { defineConfig } from "vite"
import { VitePWA } from "vite-plugin-pwa"
import react from "@vitejs/plugin-react"
import tailwind from "@tailwindcss/vite"
export default defineConfig({
  root: "apps/web",
  plugins: [
    react(),
    tailwind(),
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      manifest: {
        id: "/",
        start_url: "/",
        scope: "/",
        name: "CardStack",
        short_name: "CardStack",
        description: "Every gift card. One place.",
        display: "standalone",
        theme_color: "#4F46E5",
        background_color: "#F8FAFC",
        icons: [192, 512].flatMap((size) =>
          ["icon", "mask"].map((kind) => ({
            src: "/" + kind + "-" + size + ".png",
            sizes: size + "x" + size,
            type: "image/png",
            purpose: kind === "mask" ? "maskable" : "any",
          })),
        ),
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,png,svg,webmanifest}"],
        navigateFallbackDenylist: [/^\/api\//, /^\/healthz/],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: { outDir: "../../dist/web", emptyOutDir: true },
})
