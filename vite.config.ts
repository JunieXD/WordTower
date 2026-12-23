import { reactRouter } from "@react-router/dev/vite";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    tailwindcss(),
    reactRouter(),
    babel({ include: /\/app\/.+\.tsx?$/, plugins: ["babel-plugin-react-compiler"] }),
  ],
  // Many open it from QQ and WeChat, whose browsers can be years old.
  build: {
    target: ["ios15.4", "safari15.4", "chrome100", "firefox128"],
    // Fonts stay files: the content policy takes none from inside the page.
    assetsInlineLimit: (file) => (file.endsWith(".woff2") ? false : undefined),
  },
  server: { port: 5173, proxy: { "/api": "http://localhost:3000" } },
});
