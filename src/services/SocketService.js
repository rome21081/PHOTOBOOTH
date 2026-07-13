export class SocketService extends EventTarget {
  constructor({ reconnect = true, signalingUrl = "" } = {}) {
    super();
    this.reconnect = reconnect;
    this.signalingUrl = signalingUrl;
    this.socket = null;
    this.reconnectTimer = null;
    this.manuallyClosed = false;
    this.lastJoin = null;
    this.openedOnce = false;
    this.pendingMessages = [];
  }

  connect() {
    if (this.socket && [WebSocket.OPEN, WebSocket.CONNECTING].includes(this.socket.readyState)) return;

    this.socket = new WebSocket(getSignalingUrl(this.signalingUrl));
    this.socket.addEventListener("open", () => {
      this.openedOnce = true;
      this.dispatch("status", { status: "connected" });
      this.flushPendingMessages();
      if (this.lastJoin) this.send("join-session", this.lastJoin);
    });
    this.socket.addEventListener("message", (event) => this.handleMessage(event));
    this.socket.addEventListener("close", () => this.handleClose());
    this.socket.addEventListener("error", () => {
      this.dispatch("status", { status: "error" });
    });
  }

  handleMessage(event) {
    let message;
    try {
      message = JSON.parse(event.data);
    } catch {
      this.dispatch("connection-error", { message: "Received an invalid server message." });
      return;
    }

    this.dispatch(message.type, message.payload ?? {});
  }

  handleClose() {
    this.dispatch("status", { status: "disconnected" });
    if (!this.openedOnce) {
      this.dispatch("connection-error", {
        message: "The optional local WebSocket signaling server is not reachable. Use Supabase Realtime, or run npm start and confirm ws://localhost:3001 is listening.",
      });
    }
    if (!this.reconnect || this.manuallyClosed) return;

    window.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = window.setTimeout(() => {
      this.dispatch("status", { status: "reconnecting" });
      this.connect();
    }, 1200);
  }

  createSession() {
    this.connect();
    this.send("create-session");
  }

  joinSession(payload) {
    this.lastJoin = payload;
    this.connect();
    this.send("join-session", payload);
  }

  send(type, payload = {}) {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      this.pendingMessages.push({ type, payload });
      this.connect();
      return;
    }

    this.socket.send(JSON.stringify({ type, payload }));
  }

  flushPendingMessages() {
    const messages = this.pendingMessages.splice(0);
    messages.forEach(({ type, payload }) => this.send(type, payload));
  }

  close() {
    this.manuallyClosed = true;
    window.clearTimeout(this.reconnectTimer);
    this.socket?.close();
  }

  on(type, listener) {
    this.addEventListener(type, (event) => listener(event.detail));
  }

  dispatch(type, detail) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }
}

function getSignalingUrl(overrideUrl = "") {
  const configured = overrideUrl
    || window.PHOTOBOOTH_CONFIG?.realtime?.signalingUrl
    || window.PHOTOBOOTH_RUNTIME_CONFIG?.realtime?.signalingUrl;

  if (configured) return configured;

  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}`;
}
