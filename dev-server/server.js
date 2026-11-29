import { createServer } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { WebSocket, WebSocketServer } from "ws";

const PORT = Number(process.env.PORT || 3001);
const ROOT = resolve(".");
const SRC = join(ROOT, "src");
const SESSION_TTL_MS = Number(process.env.SESSION_TTL_MS || 30 * 60 * 1000);
const MAX_IMAGE_BYTES = Number(process.env.MAX_REMOTE_IMAGE_BYTES || 12 * 1024 * 1024);

const sessions = new Map();

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
};

const server = createServer((request, response) => {
  const url = new URL(request.url, `http://${request.headers.host}`);

  if (url.pathname === "/") {
    return text(response, "Photobooth signaling server is running. Open http://localhost:5173/ for the React app.");
  }

  const boothMatch = url.pathname.match(/^\/booth\/([A-Z0-9-]{6,32})$/i);
  if (boothMatch) {
    return redirect(response, `http://localhost:5173/booth/${boothMatch[1].toUpperCase()}`);
  }

  const cameraMatch = url.pathname.match(/^\/camera\/([A-Z0-9-]{6,32})$/i);
  if (cameraMatch) {
    return redirect(response, `http://localhost:5173/camera/${cameraMatch[1].toUpperCase()}${url.search}`);
  }

  return serveStatic(url.pathname, response);
});

const wss = new WebSocketServer({
  server,
  maxPayload: MAX_IMAGE_BYTES * 1.45,
});

wss.on("connection", (socket, request) => {
  socket.id = randomBytes(12).toString("hex");
  socket.role = null;
  socket.sessionCode = null;
  socket.isAlive = true;
  socket.on("pong", () => {
    socket.isAlive = true;
  });

  socket.on("message", (raw) => {
    let message;
    try {
      message = JSON.parse(raw.toString());
    } catch {
      return send(socket, "connection-error", { message: "Invalid socket message." });
    }

    try {
      handleMessage(socket, message);
    } catch (error) {
      if (message?.type === "capture-photo") {
        send(socket, "capture-error", { requestId: message.payload?.requestId, message: error.message });
      } else {
        send(socket, "connection-error", { message: error.message });
      }
    }
  });

  socket.on("close", () => {
    detachSocket(socket);
  });

  send(socket, "socket-ready", { socketId: socket.id });
});

setInterval(() => {
  const now = Date.now();
  for (const [code, session] of sessions) {
    if (now - session.createdAt > SESSION_TTL_MS && !session.booth && !session.camera) {
      sessions.delete(code);
      continue;
    }

    if (session.expiresAt <= now) {
      broadcast(session, "session-expired", { sessionCode: code });
      closeSession(code);
    }
  }

  for (const socket of wss.clients) {
    if (!socket.isAlive) {
      socket.terminate();
      continue;
    }
    socket.isAlive = false;
    socket.ping();
  }
}, 30_000);

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Photobooth server running at http://localhost:${PORT}`);
});

function handleMessage(socket, message) {
  const { type, payload = {} } = message;

  if (type === "create-session") {
    const code = createSessionCode();
    const session = {
      code,
      booth: socket,
      camera: null,
      cameraToken: randomBytes(18).toString("base64url"),
      createdAt: Date.now(),
      expiresAt: Date.now() + SESSION_TTL_MS,
      captureLockedUntil: 0,
      captureRequestId: null,
    };
    sessions.set(code, session);
    attachSocket(socket, code, "booth");
    return send(socket, "session-created", {
      sessionCode: code,
      cameraToken: session.cameraToken,
      expiresAt: session.expiresAt,
    });
  }

  if (type === "join-session") {
    const code = sanitizeCode(payload.sessionCode);
    const role = payload.role === "camera" ? "camera" : "booth";
    const session = sessions.get(code);

    if (!session) throw new Error("Invalid or expired session code.");

    if (role === "booth") {
      if (session.booth && session.booth !== socket) throw new Error("This booth session is already open.");
      session.booth = socket;
      attachSocket(socket, code, role);
      send(socket, "session-joined", sessionSummary(session));
      if (session.camera) send(socket, "camera-connected", { deviceName: session.camera.deviceName || "Phone camera" });
      return;
    }

    if (payload.cameraToken !== session.cameraToken) throw new Error("This camera link is not authorized for the session.");
    if (session.camera && session.camera !== socket) throw new Error("Another phone camera is already connected.");

    session.camera = socket;
    socket.deviceName = String(payload.deviceName || "Phone camera").slice(0, 80);
    attachSocket(socket, code, role);
    send(socket, "camera-authorized", sessionSummary(session));
    send(session.booth, "camera-connected", { deviceName: socket.deviceName });
    send(socket, "booth-ready", {});
    send(session.booth, "booth-ready", {});
    return;
  }

  const session = getSocketSession(socket);
  if (!session) throw new Error("Join a session before sending events.");

  if (type === "end-session") {
    broadcast(session, "session-ended", { sessionCode: session.code });
    return closeSession(session.code);
  }

  if (type === "capture-photo") {
    const now = Date.now();
    if (socket.role !== "booth") throw new Error("Only the booth can request capture.");
    if (!session.camera) throw new Error("No phone camera is connected.");
    if (session.captureLockedUntil > now) throw new Error("Capture is already in progress.");
    if (typeof payload.requestId !== "string" || !payload.requestId) throw new Error("Capture request ID is missing.");
    session.captureRequestId = payload.requestId;
    const duration = Math.max(0, Math.min(10_000, Number(payload.duration) || 0));
    session.captureLockedUntil = now + duration + 25_000;
  }

  if (type === "photo-received") {
    if (socket.role !== "camera" && payload.dataUrl) throw new Error("Only the camera can upload a captured photo.");
    validatePhotoPayload(payload);
  }

  if ((type === "photo-received" || type === "capture-error") && session.captureRequestId === payload.requestId) {
    session.captureLockedUntil = 0;
    session.captureRequestId = null;
  }

  relay(socket, session, type, payload);
}

function createSessionCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  do {
    code = Array.from({ length: 8 }, () => alphabet[randomBytes(1)[0] % alphabet.length]).join("");
  } while (sessions.has(code));
  return code;
}

function sanitizeCode(code) {
  const normalized = String(code || "").trim().toUpperCase();
  if (!/^[A-Z0-9-]{6,32}$/.test(normalized)) throw new Error("Invalid session code.");
  return normalized;
}

function validatePhotoPayload(payload) {
  const mimeType = String(payload.mimeType || "");
  const dataUrl = String(payload.dataUrl || "");
  const size = Number(payload.size || 0);
  if (!["image/jpeg", "image/webp"].includes(mimeType)) throw new Error("Unsupported image format.");
  if (!dataUrl) {
    if (size > MAX_IMAGE_BYTES) throw new Error("Captured image is too large.");
    return;
  }
  if (!dataUrl.startsWith(`data:${mimeType};base64,`)) throw new Error("Invalid image payload.");
  if (size > MAX_IMAGE_BYTES || dataUrl.length > MAX_IMAGE_BYTES * 1.45) throw new Error("Captured image is too large.");
}

function attachSocket(socket, sessionCode, role) {
  socket.sessionCode = sessionCode;
  socket.role = role;
}

function detachSocket(socket) {
  const session = getSocketSession(socket);
  if (!session) return;

  if (session.booth === socket) {
    session.booth = null;
    send(session.camera, "booth-disconnected", {});
  }

  if (session.camera === socket) {
    session.camera = null;
    session.captureLockedUntil = 0;
    session.captureRequestId = null;
    send(session.booth, "camera-disconnected", {});
  }
}

function getSocketSession(socket) {
  return socket.sessionCode ? sessions.get(socket.sessionCode) : null;
}

function relay(sender, session, type, payload) {
  const target = sender.role === "booth" ? session.camera : session.booth;
  send(target, type, payload);
}

function broadcast(session, type, payload) {
  send(session.booth, type, payload);
  send(session.camera, type, payload);
}

function closeSession(code) {
  const session = sessions.get(code);
  if (!session) return;
  if (session.booth) session.booth.sessionCode = null;
  if (session.camera) session.camera.sessionCode = null;
  sessions.delete(code);
}

function sessionSummary(session) {
  return {
    sessionCode: session.code,
    expiresAt: session.expiresAt,
    cameraConnected: Boolean(session.camera),
  };
}

function send(socket, type, payload = {}) {
  if (!socket || socket.readyState !== WebSocket.OPEN) return;
  socket.send(JSON.stringify({ type, payload }));
}

function redirect(response, location) {
  response.writeHead(302, { Location: location });
  response.end();
}

function text(response, body) {
  response.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
  response.end(body);
}

function serveHtml(response, filePath, headInjection = "", config = {}) {
  const text = createReadStream(filePath, { encoding: "utf8" });
  let html = "";
  text.on("data", (chunk) => {
    html += chunk;
  });
  text.on("end", () => {
    const runtimeConfig = {
      app: {
        publicBaseUrl: process.env.PUBLIC_BASE_URL || "",
      },
      realtime: {
        provider: "websocket",
        signalingUrl: "",
        supabaseUrl: "",
        supabaseAnonKey: "",
      },
      webrtc: {
        stunUrls: splitEnv(process.env.STUN_URLS, ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"]),
        turnUrls: splitEnv(process.env.TURN_URLS),
        turnUsername: process.env.TURN_USERNAME || "",
        turnCredential: process.env.TURN_CREDENTIAL || "",
      },
    };
    const configScript = `<script>window.PHOTOBOOTH_ROUTE=${JSON.stringify(config)};</script>`;
    const runtimeScript = `<script>window.PHOTOBOOTH_RUNTIME_CONFIG=${JSON.stringify(runtimeConfig)};</script>`;
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end(html.replace("<head>", `<head>${headInjection}${configScript}${runtimeScript}`));
  });
  text.on("error", () => notFound(response));
}

function splitEnv(value, fallback = []) {
  if (!value) return fallback;
  return value.split(",").map((item) => item.trim()).filter(Boolean);
}

function serveStatic(pathname, response) {
  const decoded = decodeURIComponent(pathname);
  const resolved = normalize(join(ROOT, decoded));
  if (!resolved.startsWith(ROOT)) return notFound(response);

  const filePath = existsSync(resolved) && statSync(resolved).isFile() ? resolved : null;
  if (!filePath) return notFound(response);

  response.writeHead(200, { "Content-Type": mimeTypes[extname(filePath).toLowerCase()] || "application/octet-stream" });
  createReadStream(filePath).pipe(response);
}

function notFound(response) {
  response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  response.end("Not found");
}
