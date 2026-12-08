import "./styles/replay.css";
import { readReplayUrl } from "./services/movingPhotoShare.js";

const replay = readReplayUrl(location.hash);
const photo = document.querySelector("#photo");
const mount = document.querySelector("#scanner");
const player = document.querySelector("#player");
const status = document.querySelector("#status");
const scan = document.querySelector("#scan");
const watch = document.querySelector("#watch");

let scanSession;
let targetData;
let mode = "photo";

if (!replay) {
  status.textContent = "Open the link from your printed Moving Photo to start.";
} else {
  photo.src = replay.imageUrl;
  photo.hidden = false;
  scan.hidden = false;
  watch.hidden = false;
  scan.addEventListener("click", () => {
    if (mode === "scan") showPhoto();
    else startCamera();
  });
  watch.addEventListener("click", () => {
    if (mode === "watch") showPhoto();
    else watchClip();
  });
  player.addEventListener("error", () => {
    if (mode === "watch") status.textContent = "The clip could not be loaded. Check your connection and try again.";
  });
  window.addEventListener("pagehide", () => {
    if (mode !== "photo") showPhoto();
  });
}

function setMode(next) {
  mode = next;
  photo.hidden = mode !== "photo";
  mount.hidden = mode !== "scan";
  player.hidden = mode !== "watch";
  scan.textContent = mode === "scan" ? "Close camera" : "Open camera";
  watch.textContent = mode === "watch" ? "Back to photo" : "Watch clip";
}

function showPhoto(message = "Open the camera, then point it at the printed photo.") {
  stopCamera();
  player.pause();
  setMode("photo");
  status.textContent = message;
}

function watchClip() {
  stopCamera();
  setMode("watch");
  status.textContent = "Playing the three-second clip.";
  if (!player.hasAttribute("src") || player.error) {
    player.src = replay.videoUrl;
  } else {
    player.currentTime = 0;
  }
  player.play().catch(() => {});
}

function stopCamera() {
  if (!scanSession) return;
  scanSession.abort.abort();
  scanSession.scanner?.stop();
  scanSession.stream?.getTracks().forEach((track) => track.stop());
  scanSession = null;
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    showPhoto("Camera scanning needs a secure page and camera access. You can still watch the clip.");
    return;
  }

  player.pause();
  setMode("scan");
  status.textContent = "Preparing camera and photo…";
  const session = { abort: new AbortController() };
  scanSession = session;
  const { signal } = session.abort;
  const updateStatus = (message) => {
    if (!signal.aborted) status.textContent = message;
  };

  try {
    const camera = navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: "environment" }, width: { ideal: 640 }, height: { ideal: 480 } },
    }).then((stream) => {
      if (signal.aborted) stream.getTracks().forEach((track) => track.stop());
      else session.stream = stream;
      return stream;
    });
    const tracker = import("./services/movingPhotoScanner.js");
    const target = tracker.then(async ({ preparePrintTarget }) => {
      if (!targetData) targetData = await preparePrintTarget(replay.imageUrl, signal);
      return targetData;
    });
    const [stream, { createPrintScanner }, compiled] = await Promise.all([camera, tracker, target]);
    if (signal.aborted) return;

    const clip = document.createElement("video");
    clip.crossOrigin = "anonymous";
    clip.muted = true;
    clip.loop = true;
    clip.playsInline = true;
    clip.preload = "auto";
    clip.addEventListener("error", () => updateStatus("The replay could not be loaded. Try Watch clip."));
    clip.src = replay.videoUrl;
    const scanning = "Point the camera at the photo inside the printed border.";
    session.scanner = createPrintScanner({
      mount, stream, clip, target: compiled, filter: replay.filter,
      onFound: () => updateStatus("Playing on the photo. Keep it in view."),
      onLost: () => updateStatus(scanning),
      onError: updateStatus,
    });
    await session.scanner.start();
    updateStatus(scanning);
  } catch (error) {
    if (signal.aborted) return;
    if (error?.name === "NotAllowedError") {
      showPhoto("Allow camera access in your browser and tap Open camera again, or choose Watch clip.");
    } else {
      showPhoto(`${error?.message || "Camera scanning could not start."} You can still watch the clip.`);
    }
  }
}
