const isLocalPhotobooth =
  window.location.hostname === "localhost" ||
  window.location.hostname === "127.0.0.1";

window.PHOTOBOOTH_CONFIG = {
  app: {
    publicBaseUrl: isLocalPhotobooth
      ? window.location.origin
      : "https://photobooth-six-alpha.vercel.app",
  },
  realtime: {
    provider: isLocalPhotobooth ? "websocket" : "supabase",
    signalingUrl: isLocalPhotobooth
      ? `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.hostname}:3001`
      : "",
    supabaseUrl: import.meta.env.VITE_SUPABASE_URL || "https://esqzkjryddshehkkhtll.supabase.co",
    supabaseAnonKey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_gj1nUE_qtvBUPo74XKtUaw_oJN7eOAI",
  },
};
