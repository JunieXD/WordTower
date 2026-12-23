import type { Config } from "@react-router/dev/config";

export default {
  // Everything behind the landing page is one person's own, so the pages are built once and the
  // server only answers the API (server/platform/static.ts serves both).
  ssr: false,
} satisfies Config;
