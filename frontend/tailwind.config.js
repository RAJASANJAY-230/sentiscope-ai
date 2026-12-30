/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    container: { center: true, padding: "1.5rem", screens: { "2xl": "1440px" } },
    extend: {
      colors: {
        background: "var(--background)",
        surface: "var(--surface)",
        "surface-2": "var(--surface-2)",
        border: "var(--border)",
        primary: { DEFAULT: "var(--primary)", hover: "var(--primary-hover)", foreground: "#FFFFFF" },
        foreground: "var(--text)",
        muted: "var(--text-muted)",
        positive: "var(--positive)",
        negative: "var(--negative)",
        neutral: "var(--neutral)",
      },
      borderRadius: { card: "16px", lg: "14px" },
      boxShadow: {
        soft: "0 1px 2px rgba(15, 23, 42, 0.04), 0 4px 16px rgba(15, 23, 42, 0.05)",
      },
      fontFamily: { sans: ["'Inter Variable'", "Inter", "ui-sans-serif", "system-ui", "sans-serif"] },
    },
  },
  plugins: [],
};
