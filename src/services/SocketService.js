export class SocketService extends EventTarget {
  constructor({ reconnect = true } = {}) {
    super();
    this.reconnect = reconnect;
    this.socket = null;
    this.reconnectTimer = null;
    this.manuallyClosed = false;
    this.lastJoin = null;
  }

  connect() {
    if (this.socket && [WebSocket.OPEN, WebSocket.CONNECTING].includes(this.socket.readyState)) return;

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    this.socket = new WebSocket(`${protocol}//${window.location.host}`);
    this.socket.addEventListener("open", () => {
      this.dispatch("status", { status: "connected" });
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
      window.setTimeout(() => this.send(type, payload), 250);
      return;
    }

    this.socket.send(JSON.stringify({ type, payload }));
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
