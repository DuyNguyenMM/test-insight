import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Priority colors
        p0: "#ef4444",
        p1: "#f97316",
        p2: "#eab308",
        p3: "#6b7280",
        flaky: "#a855f7",
      },
    },
  },
  plugins: [],
} satisfies Config;
