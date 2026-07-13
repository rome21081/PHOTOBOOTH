import { PhotoboothApp } from "./app.js";

const runtimeConfig = window.PHOTOBOOTH_RUNTIME_CONFIG ?? {};
const userConfig = window.PHOTOBOOTH_CONFIG ?? {};
window.PHOTOBOOTH_CONFIG = {
  cloudinary: {
    cloudName: userConfig.cloudinary?.cloudName ?? "dfr7tqzmn",
    uploadPreset: userConfig.cloudinary?.uploadPreset ?? "Photobooth",
    folder: userConfig.cloudinary?.folder ?? "photobooth",
    logoPublicId: userConfig.cloudinary?.logoPublicId ?? "",
  },
  app: {
    publicBaseUrl: userConfig.app?.publicBaseUrl ?? runtimeConfig.app?.publicBaseUrl ?? "",
  },
  qr: {
    libraryUrl: userConfig.qr?.libraryUrl ?? "https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js",
    size: userConfig.qr?.size ?? 280,
  },
  realtime: {
    signalingUrl: userConfig.realtime?.signalingUrl ?? runtimeConfig.realtime?.signalingUrl ?? "",
  },
  webrtc: {
    stunUrls: userConfig.webrtc?.stunUrls ?? runtimeConfig.webrtc?.stunUrls ?? ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"],
    turnUrls: userConfig.webrtc?.turnUrls ?? runtimeConfig.webrtc?.turnUrls ?? [],
    turnUsername: userConfig.webrtc?.turnUsername ?? runtimeConfig.webrtc?.turnUsername ?? "",
    turnCredential: userConfig.webrtc?.turnCredential ?? runtimeConfig.webrtc?.turnCredential ?? "",
  },
};

const app = new PhotoboothApp(document.querySelector("#app"));
app.start().catch((error) => {
  document.querySelector("#app").innerHTML = `
    <main class="mx-auto max-w-2xl rounded-lg border border-rose-200 bg-rose-50 p-6 text-rose-950">
      <h1 class="text-xl font-bold">The photobooth could not start</h1>
      <p class="mt-2 text-sm">${error.message}</p>
    </main>
  `;
  console.error(error);
});
