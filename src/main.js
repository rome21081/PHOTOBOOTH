import { PhotoboothApp } from "./app.js";

const runtimeConfig = window.PHOTOBOOTH_RUNTIME_CONFIG ?? {};
window.PHOTOBOOTH_CONFIG = window.PHOTOBOOTH_CONFIG ?? {
  cloudinary: {
    cloudName: "dfr7tqzmn",
    uploadPreset: "Photobooth",
    folder: "photobooth",
    logoPublicId: "",
  },
  app: {
    publicBaseUrl: runtimeConfig.app?.publicBaseUrl ?? "",
  },
  qr: {
    libraryUrl: "https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js",
    size: 280,
  },
  webrtc: {
    stunUrls: runtimeConfig.webrtc?.stunUrls ?? ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"],
    turnUrls: runtimeConfig.webrtc?.turnUrls ?? [],
    turnUsername: runtimeConfig.webrtc?.turnUsername ?? "",
    turnCredential: runtimeConfig.webrtc?.turnCredential ?? "",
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
