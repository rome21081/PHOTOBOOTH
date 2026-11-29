export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      fontFamily: {
        display: ["Comfortaa", "cursive"],
        sans: ["Inter", "system-ui", "sans-serif"],
      },
      colors: {
        brand: {
          ink: "#111827",
          rose: "#be123c",
          wine: "#881337",
          sky: "#0369a1",
          gold: "#fbbf24",
        },
        booth: {
          paper: "#faf7f3",
          border: "#ded4cc",
          wine: "#68112b",
        },
      },
      boxShadow: {
        studio: "0 18px 50px rgba(15, 23, 42, 0.08)",
        panel: "0 1px 2px rgba(15, 23, 42, 0.06), 0 8px 24px rgba(15, 23, 42, 0.06)",
      },
    },
  },
};
