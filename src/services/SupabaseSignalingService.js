import { debugLog } from "./logger.js";
import { createClient } from "@supabase/supabase-js";

export class SupabaseSignalingService extends EventTarget {
  constructor({ supabaseUrl, supabaseAnonKey, clientId = createClientId() } = {}) {
    super();
    this.supabaseUrl = supabaseUrl;
    this.supabaseAnonKey = supabaseAnonKey;
    this.clientId = clientId;
    this.client = null;
    this.channel = null;
    this.roomId = null;
    this.role = null;
    this.cameraToken = "";
    this.joined = false;
    this.unsubscribeHandlers = [];
  }

  async connect() {
    if (this.client) return;
    if (!this.supabaseUrl || !this.supabaseAnonKey) {
      throw new Error("Supabase Realtime is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in Vercel.");
    }

    debugLog("Supabase client initialized");
    this.client = createClient(this.supabaseUrl, this.supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      realtime: {
        params: {
          eventsPerSecond: 20,
        },
      },
    });
  }

  async createSession() {
    await this.connect();
    this.dispatch("session-created", {
      sessionCode: createSessionCode(),
      cameraToken: createCameraToken(),
      expiresAt: Date.now() + 30 * 60 * 1000,
    });
  }

  async joinSession({ role, sessionCode, cameraToken }) {
    await this.connect();
    await this.leaveChannel();

    this.roomId = sanitizeRoomId(sessionCode);
    this.role = role === "camera" ? "camera" : "booth";
    this.cameraToken = cameraToken || "";
    const tokenHash = await hashText(this.cameraToken);

    this.channel = this.client.channel(`photobooth:${this.roomId}`, {
      config: {
        broadcast: { self: false, ack: true },
        presence: { key: this.clientId },
      },
    });

    debugLog("channel subscribing", this.roomId, this.role);

    this.channel
      .on("broadcast", { event: "signal" }, ({ payload }) => this.handleSignal(payload))
      .on("presence", { event: "sync" }, () => this.handlePresenceSync())
      .on("presence", { event: "join" }, ({ newPresences }) => {
        newPresences.forEach((presence) => this.handlePeerJoined(presence));
      })
      .on("presence", { event: "leave" }, ({ leftPresences }) => {
        leftPresences.forEach((presence) => this.handlePeerLeft(presence));
      });

    const status = await new Promise((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error("Supabase channel subscription timed out.")), 10000);
      this.channel.subscribe((currentStatus, error) => {
        if (currentStatus === "SUBSCRIBED") {
          window.clearTimeout(timeout);
          resolve(currentStatus);
        }
        if (currentStatus === "CHANNEL_ERROR" || currentStatus === "TIMED_OUT" || currentStatus === "CLOSED") {
          window.clearTimeout(timeout);
          reject(error || new Error(`Supabase channel ${currentStatus.toLowerCase()}.`));
        }
      });
    });

    if (status !== "SUBSCRIBED") return;
    debugLog("channel subscribed", this.roomId);

    const duplicate = this.findPresenceByRole(this.role);
    if (duplicate) {
      const message = this.role === "camera" ? "Another phone camera is already connected." : "This booth session is already open.";
      this.dispatch("connection-error", { message });
      await this.leaveChannel();
      return;
    }

    await this.channel.track({
      clientId: this.clientId,
      role: this.role,
      deviceName: getDeviceName(this.role),
      cameraTokenHash: tokenHash,
      joinedAt: Date.now(),
    });

    this.joined = true;
    this.dispatch("status", { status: "connected" });
    this.dispatch("room-joined", { roomId: this.roomId, role: this.role });
    if (this.role === "camera") this.dispatch("camera-authorized", { sessionCode: this.roomId });
    this.dispatch("session-joined", {
      sessionCode: this.roomId,
      cameraConnected: Boolean(this.findPresenceByRole("camera")),
    });
    debugLog("room joined", this.roomId, this.role);
    this.handlePresenceSync();
  }

  handleSignal(message) {
    if (!message || message.senderId === this.clientId) return;
    if (message.sessionId !== this.roomId) return;
    if (message.targetRole && message.targetRole !== this.role) return;

    const type = mapInboundType(message.type);
    debugMessage(type, "received");
    this.dispatch(type, message.payload ?? {});
  }

  async handlePresenceSync() {
    if (!this.joined) return;
    debugLog("presence synced");
    const camera = this.findPresenceByRole("camera");
    const booth = this.findPresenceByRole("booth");

    if (this.role === "booth" && camera) {
      const expectedHash = await hashText(this.cameraToken);
      if (!expectedHash || camera.cameraTokenHash !== expectedHash) {
        this.dispatch("connection-error", { message: "Unauthorized phone camera attempted to join this session." });
        return;
      }
      this.handlePeerJoined(camera);
    }

    if (this.role === "camera" && booth) {
      this.handlePeerJoined(booth);
    }
  }

  async handlePeerJoined(presence) {
    if (!this.joined || !presence || presence.clientId === this.clientId || !presence.role) return;
    if (presence.role === "camera") debugLog("camera joined");
    if (presence.role === "booth") debugLog("booth joined");
    if (this.role === "booth" && presence.role === "camera") {
      const expectedHash = await hashText(this.cameraToken);
      if (!expectedHash || presence.cameraTokenHash !== expectedHash) return;
    }
    this.dispatch("peer-joined", { role: presence.role, deviceName: presence.deviceName });
    this.dispatch(presence.role === "camera" ? "camera-connected" : "booth-ready", {
      deviceName: presence.deviceName || "Connected device",
    });
  }

  handlePeerLeft(presence) {
    if (!presence || presence.clientId === this.clientId || !presence.role) return;
    this.dispatch("peer-left", { role: presence.role });
    this.dispatch(presence.role === "camera" ? "camera-disconnected" : "booth-disconnected", {});
    debugLog(`${presence.role} left`);
  }

  send(type, payload = {}) {
    if (!this.channel || !this.joined) {
      if (type === "end-session") return;
      this.dispatch("connection-error", { message: "Join a Supabase Realtime room before sending messages." });
      return;
    }

    const outboundType = mapOutboundType(type);
    debugMessage(type, "sent");
    this.channel.send({
      type: "broadcast",
      event: "signal",
      payload: {
        type: outboundType,
        sessionId: this.roomId,
        senderRole: this.role,
        targetRole: this.role === "booth" ? "camera" : "booth",
        senderId: this.clientId,
        sentAt: Date.now(),
        payload,
      },
    });
  }

  async close() {
    await this.leaveChannel();
    this.client?.realtime.disconnect();
  }

  async leaveChannel() {
    if (!this.channel) return;
    debugLog("channel unsubscribed");
    await this.channel.untrack();
    await this.client.removeChannel(this.channel);
    this.channel = null;
    this.joined = false;
  }

  findPresenceByRole(role) {
    if (!this.channel) return null;
    const state = this.channel.presenceState();
    return Object.values(state).flat().find((presence) => presence.role === role && presence.clientId !== this.clientId) || null;
  }

  on(type, listener) {
    this.addEventListener(type, (event) => listener(event.detail));
  }

  dispatch(type, detail) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }
}

function createSessionCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

function createCameraToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function createClientId() {
  return `client-${crypto.randomUUID?.() ?? Date.now().toString(36)}`;
}

function sanitizeRoomId(value) {
  const roomId = String(value || "").trim().toUpperCase();
  if (!/^[A-Z0-9-]{6,32}$/.test(roomId)) throw new Error("Invalid session ID.");
  return roomId;
}

async function hashText(value) {
  if (!value || !crypto.subtle) return "";
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function getDeviceName(role) {
  const platform = navigator.userAgentData?.platform || navigator.platform || "Browser";
  return role === "camera" ? `${platform} phone camera` : `${platform} booth`;
}

function mapOutboundType(type) {
  return {
    "webrtc-offer": "offer",
    "webrtc-answer": "answer",
    "ice-candidate": "ice-candidate",
    "photo-upload-progress": "capture-started",
    "photo-received": "photo-ready",
  }[type] ?? type;
}

function mapInboundType(type) {
  return {
    offer: "webrtc-offer",
    answer: "webrtc-answer",
    "photo-ready": "photo-received",
    "capture-started": "photo-upload-progress",
  }[type] ?? type;
}

function debugMessage(type, direction) {
  const labels = {
    "webrtc-offer": "offer",
    "webrtc-answer": "answer",
    "ice-candidate": "ICE candidate",
  };
  debugLog(`${labels[type] ?? type} ${direction}`);
}
