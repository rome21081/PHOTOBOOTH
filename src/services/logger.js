export const isLocalEnvironment = () =>
  ["localhost", "127.0.0.1"].includes(window.location.hostname);

export const debugLog = (...args) => {
  if (isLocalEnvironment()) {
    console.debug("[photobooth]", ...args);
  }
};
