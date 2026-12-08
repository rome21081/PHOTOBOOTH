const { app, BrowserWindow, net, protocol, session } = require("electron");
const path = require("node:path");
const { readFileSync } = require("node:fs");
const { pathToFileURL } = require("node:url");

const appUrl = "photobooth://studio/index.html";
const webRoot = path.join(__dirname, "dist");
const viewerOrigin = readFileSync(path.join(webRoot, "viewer-origin.txt"), "utf8");
const contentPolicy = [
  "default-src 'self'",
  `connect-src https://api.cloudinary.com ${viewerOrigin}`,
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
].join("; ");

protocol.registerSchemesAsPrivileged([
  { scheme: "photobooth", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);

async function serveApp(request) {
  const url = new URL(request.url);
  if (url.hostname !== "studio" || request.method !== "GET") {
    return new Response(null, { status: 404 });
  }

  let filename;
  try {
    filename = path.resolve(webRoot, "." + decodeURIComponent(url.pathname));
  } catch {
    return new Response(null, { status: 400 });
  }
  const relativePath = path.relative(webRoot, filename);
  if (!relativePath || relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
    return new Response(null, { status: 404 });
  }

  try {
    const response = await net.fetch(pathToFileURL(filename).href);
    const headers = new Headers(response.headers);
    headers.set("Content-Security-Policy", contentPolicy);
    return new Response(response.body, { status: response.status, headers });
  } catch {
    return new Response(null, { status: 404 });
  }
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1400,
    height: 950,
    minWidth: 640,
    minHeight: 520,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  return window.loadURL(appUrl);
}

app.whenReady().then(() => {
  protocol.handle("photobooth", serveApp);
  session.defaultSession.setPermissionCheckHandler((contents, permission, origin, details) =>
    contents?.getURL() === appUrl && permission === "media" && details.mediaType === "video",
  );
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback, details) => {
    callback(
      contents.getURL() === appUrl
      && details.requestingUrl === appUrl
      && permission === "media"
      && details.mediaTypes?.length === 1
      && details.mediaTypes[0] === "video",
    );
  });
  return createWindow();
}).catch((error) => {
  console.error("Could not open YAKAP Photobooth:", error);
  app.exit(1);
});

app.on("window-all-closed", () => app.quit());
