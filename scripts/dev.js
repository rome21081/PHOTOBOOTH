import { spawn } from "node:child_process";

const children = [
  spawn("node", ["dev-server/server.js"], {
    env: { ...process.env, PORT: process.env.SIGNALING_PORT || "3001" },
    shell: true,
    stdio: "inherit",
  }),
  spawn("vite", ["--host", "0.0.0.0"], {
    shell: true,
    stdio: "inherit",
  }),
];

const stop = () => children.forEach((child) => child.kill());

process.on("SIGINT", () => {
  stop();
  process.exit(0);
});

process.on("SIGTERM", () => {
  stop();
  process.exit(0);
});
