/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        display: ["var(--ui-font-display)", "Space Grotesk", "sans-serif"],
        body: ["var(--ui-font-body)", "Plus Jakarta Sans", "Inter", "sans-serif"],
        mono: ["var(--ui-font-mono)", "JetBrains Mono", "monospace"],
      },
    },
  },
  plugins: [],
};
