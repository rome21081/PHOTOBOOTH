import { isLocalEnvironment } from "./logger.js";
import { SocketService } from "./SocketService.js";
import { SupabaseSignalingService } from "./SupabaseSignalingService.js";

export function createSignalingService() {
  const config = window.PHOTOBOOTH_CONFIG?.realtime ?? {};
  const provider = config.provider || (isLocalEnvironment() ? "websocket" : "supabase");

  if (provider === "supabase") {
    return new SupabaseSignalingService({
      supabaseUrl: config.supabaseUrl,
      supabaseAnonKey: config.supabaseAnonKey,
    });
  }

  return new SocketService({
    signalingUrl: config.signalingUrl || "",
  });
}
