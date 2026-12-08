import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import "@fontsource/comfortaa/latin-700.css";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import { LAYOUTS, APP_STEPS, FILTERS, FRAME_COLORS, TEXT_COLORS } from "./utils/constants.js";
import { PhotoboothState } from "./utils/PhotoboothState.js";
import { QRService } from "./services/qrService.js";
import { RemoteCameraService } from "./services/RemoteCameraService.js";
import { CompositionService } from "./services/CompositionService.js";
import { CloudinaryService } from "./services/cloudinaryService.js";
import { ExportService } from "./services/exportService.js";
import { movingPhotoDuration, recordMovingPhoto, supportsMovingPhoto } from "./services/movingPhotoCapture.js";
import { MovingPhotoExport } from "./MovingPhotoExport.jsx";
import { createSignalingService } from "./services/SignalingService.js";
import { WebRTCService } from "./services/WebRTCService.js";
import { sleep } from "./utils/dom.js";

const buttonClasses = {
  primary: "inline-flex min-h-11 items-center justify-center rounded-md bg-slate-950 px-5 py-3 text-sm font-semibold text-white shadow-panel transition hover:-translate-y-0.5 hover:bg-slate-800 focus:outline-none focus:ring-4 focus:ring-slate-300 disabled:translate-y-0 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 disabled:shadow-none",
  secondary: "inline-flex min-h-11 items-center justify-center rounded-md border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50 focus:outline-none focus:ring-4 focus:ring-slate-200",
  chip: "rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-slate-50",
  chipActive: "rounded-md border border-slate-950 bg-slate-950 px-3 py-2.5 text-sm font-semibold text-white shadow-sm",
};

const boothAction = "inline-flex min-h-11 items-center justify-center rounded-xl bg-booth-wine px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-wine focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-booth-wine disabled:cursor-not-allowed disabled:opacity-50";

const desktop = import.meta.env.MODE === "desktop";
if (!desktop) await import("./config.js");
const runtimeConfig = window.PHOTOBOOTH_RUNTIME_CONFIG ?? {};
const userConfig = window.PHOTOBOOTH_CONFIG ?? {};
const publicRuntimeConfig = desktop ? {} : await loadPublicRuntimeConfig();
const firstValue = (...values) => values.find((value) => value !== undefined && value !== null && value !== "") ?? "";

window.PHOTOBOOTH_CONFIG = {
  cloudinary: {
    cloudName: userConfig.cloudinary?.cloudName ?? "dfr7tqzmn",
    uploadPreset: userConfig.cloudinary?.uploadPreset ?? "Photobooth",
    folder: userConfig.cloudinary?.folder ?? "photobooth",
    logoPublicId: userConfig.cloudinary?.logoPublicId ?? "",
  },
  app: {
    publicBaseUrl: firstValue(userConfig.app?.publicBaseUrl, runtimeConfig.app?.publicBaseUrl),
  },
  qr: {
    libraryUrl: userConfig.qr?.libraryUrl ?? "https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js",
    size: userConfig.qr?.size ?? 280,
  },
  realtime: {
    provider: firstValue(userConfig.realtime?.provider, runtimeConfig.realtime?.provider),
    signalingUrl: firstValue(userConfig.realtime?.signalingUrl, runtimeConfig.realtime?.signalingUrl),
    supabaseUrl: firstValue(userConfig.realtime?.supabaseUrl, publicRuntimeConfig.supabaseUrl),
    supabaseAnonKey: firstValue(userConfig.realtime?.supabaseAnonKey, publicRuntimeConfig.supabaseAnonKey),
  },
  webrtc: {
    stunUrls: userConfig.webrtc?.stunUrls ?? runtimeConfig.webrtc?.stunUrls ?? ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"],
    turnUrls: userConfig.webrtc?.turnUrls ?? runtimeConfig.webrtc?.turnUrls ?? [],
    turnUsername: userConfig.webrtc?.turnUsername ?? runtimeConfig.webrtc?.turnUsername ?? "",
    turnCredential: userConfig.webrtc?.turnCredential ?? runtimeConfig.webrtc?.turnCredential ?? "",
  },
};

function App() {
  const cameraMatch = window.location.pathname.match(/^\/camera\/([^/]+)/);
  if (cameraMatch) return <PhoneCameraPage sessionCode={cameraMatch[1].toUpperCase()} />;
  return <BoothApp />;
}

function BoothApp() {
  const stateRef = useRef(new PhotoboothState());
  const [, forceRender] = useState(0);
  const [step, setStep] = useState(0);
  const [message, setMessage] = useState("");
  const [devices, setDevices] = useState([]);
  const [cameraSource, setCameraSource] = useState("device");
  const [remoteStatus, setRemoteStatus] = useState({ state: "idle", label: "Waiting for phone", message: "" });
  const [remoteSession, setRemoteSession] = useState(null);
  const [captureStatus, setCaptureStatus] = useState("");
  const [countdown, setCountdown] = useState(null);
  const [autoCapturing, setAutoCapturing] = useState(false);
  const cameraPreviewRef = useRef(null);
  const captureVideoRef = useRef(null);
  const compositionRef = useRef(null);
  const templateInputRef = useRef(null);
  const slotInputRef = useRef(null);
  const qrService = useMemo(() => new QRService(window.PHOTOBOOTH_CONFIG.qr), []);
  const remoteCamera = useMemo(() => new RemoteCameraService({ qrService }), [qrService]);
  const composition = useMemo(() => new CompositionService(stateRef.current), []);
  const exporter = useMemo(() => new ExportService({
    cloudinaryService: new CloudinaryService(window.PHOTOBOOTH_CONFIG.cloudinary),
    qrService,
    publicBaseUrl: window.PHOTOBOOTH_CONFIG.app.publicBaseUrl,
  }), [qrService]);

  const rerender = () => forceRender((value) => value + 1);
  const state = stateRef.current;
  const attachVideoStream = useCallback((video, stream) => {
    if (!video || !stream) return;
    if (video.srcObject !== stream) video.srcObject = stream;
    video.play?.().catch(() => {});
  }, []);
  const setCameraPreviewElement = useCallback((video) => {
    cameraPreviewRef.current = video;
    if (!video) return;
    if (cameraSource === "device") {
      attachVideoStream(video, state.stream);
    } else {
      remoteCamera.addPreviewTarget(video);
    }
  }, [attachVideoStream, cameraSource, remoteCamera, state]);
  const setCaptureVideoElement = useCallback((video) => {
    captureVideoRef.current = video;
    if (!video) return;
    if (cameraSource === "device") {
      attachVideoStream(video, state.stream);
    } else {
      remoteCamera.addPreviewTarget(video);
    }
  }, [attachVideoStream, cameraSource, remoteCamera, state]);

  useEffect(() => {
    remoteCamera.on("session", setRemoteSession);
    remoteCamera.on("state-change", setRemoteStatus);
    return () => remoteCamera.endSession();
  }, [remoteCamera]);

  useEffect(() => {
    if (cameraSource === "device") startLocalCamera();
    if (cameraSource === "remote") stopLocalCamera();
    return () => {};
  }, [cameraSource]);

  useEffect(() => {
    if (step === 3 && compositionRef.current) composition.render(compositionRef.current);
  });

  async function startLocalCamera(constraints = {}) {
    if (!navigator.mediaDevices?.getUserMedia) {
      setMessage(desktop ? "Camera unavailable. Check Windows camera permissions." : "Camera unavailable. Use a modern browser with camera support.");
      return;
    }
    try {
      stopLocalCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30, max: 30 },
          ...constraints,
        },
        audio: false,
      });
      state.stream = stream;
      attachVideoStream(cameraPreviewRef.current, stream);
      attachVideoStream(captureVideoRef.current, stream);
      const list = await navigator.mediaDevices.enumerateDevices();
      const cameras = list.filter((device) => device.kind === "videoinput");
      setDevices(cameras);
      state.availableDevices = cameras;
      state.currentDeviceId = stream.getVideoTracks()[0]?.getSettings?.().deviceId;
      setMessage("");
      rerender();
    } catch (error) {
      setMessage(error.message);
    }
  }

  function stopLocalCamera() {
    state.stream?.getTracks().forEach((track) => track.stop());
    state.stream = null;
  }

  function selectLayout(key) {
    const layout = LAYOUTS[key];
    state.selectedLayout = key;
    state.photoSlots = layout.slots;
    state.maxPhotos = layout.photoCount;
    state.capturedPhotos = Array(layout.photoCount).fill(null);
    state.movingPhotoEnabled = false;
    state.movingPhotoClip = null;
    state.currentPhotoIndex = 0;
    state.customTemplate = null;
    rerender();
  }

  async function uploadTemplate(file) {
    if (!file || file.type !== "image/png") return;
    const source = await fileToDataUrl(file);
    const image = await loadImage(source);
    const margin = image.width * 0.1;
    const slotWidth = image.width - margin * 2;
    const slotHeight = (image.height - margin * 5) / 4;
    state.selectedLayout = "custom";
    state.customTemplate = image;
    state.maxPhotos = 4;
    state.capturedPhotos = Array(4).fill(null);
    state.movingPhotoEnabled = false;
    state.movingPhotoClip = null;
    state.currentPhotoIndex = 0;
    state.photoSlots = Array.from({ length: 4 }, (_, index) => ({
      x: margin,
      y: margin * (index + 1) + slotHeight * index,
      width: slotWidth,
      height: slotHeight,
    }));
    rerender();
  }

  async function captureWithCountdown(duration = 3000) {
    if (state.isCapturing || state.currentPhotoIndex >= state.maxPhotos) return false;
    state.isCapturing = true;
    let recording;
    let recordingFailed = false;
    setCaptureStatus(`Taking photo ${state.capturedPhotos.filter(Boolean).length + 1} of ${state.maxPhotos}…`);
    try {
      const remotePhoto = cameraSource === "remote"
        ? remoteCamera.capture({ duration, quality: state.remoteCaptureQuality }).then(
          (source) => ({ source }),
          (error) => ({ error }),
        )
        : null;
      const shutterTime = performance.now() + duration;
      for (let second = duration / 1000; second > 0; second -= 1) {
        setCountdown(second);
        if (second * 1000 === movingPhotoDuration && cameraSource === "device"
          && state.selectedLayout === "polaroid" && state.movingPhotoEnabled) {
          try {
            recording = recordMovingPhoto(state.stream);
          } catch {
            recordingFailed = true;
          }
        }
        await sleep(Math.max(0, shutterTime - (second - 1) * 1000 - performance.now()));
      }
      setCountdown(null);
      if (remotePhoto) {
        const { source, error } = await remotePhoto;
        if (error) throw error;
        applyCapturedPhoto(source);
      } else {
        const photo = captureLocalPhoto();
        recording?.stop();
        const source = await photo;
        state.movingPhotoClip = recording ? await recording.clip : null;
        applyCapturedPhoto(source);
        if (recordingFailed || (recording && !state.movingPhotoClip)) {
          setCaptureStatus("Photo saved. Retake it to try recording the Moving Photo clip again.");
        }
      }
      return true;
    } catch (error) {
      setCaptureStatus(error.message || "Could not capture the photo. Try again.");
      return false;
    } finally {
      recording?.stop();
      state.isCapturing = false;
      setCountdown(null);
      rerender();
    }
  }

  async function captureLocalPhoto() {
    const video = captureVideoRef.current;
    if (!video?.videoWidth) {
      throw new Error("Camera is still warming up. Check the camera preview and try again.");
    }
    const scale = Math.min(1, 1600 / video.videoWidth, 1200 / video.videoHeight);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d", { alpha: false }).drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await canvasToBlob(canvas, "image/jpeg", 0.86);
    return URL.createObjectURL(blob);
  }

  function applyCapturedPhoto(source) {
    state.capturedPhotos[state.currentPhotoIndex] = source;
    const nextEmptySlot = state.capturedPhotos.findIndex((photo) => !photo);
    state.currentPhotoIndex = nextEmptySlot === -1 ? state.maxPhotos : nextEmptySlot;
    setCaptureStatus(state.allPhotosCaptured() ? "All photos captured. Ready to continue." : "Photo captured.");
  }

  async function startAutoCapture(duration) {
    if (autoCapturing || state.isCapturing) return;
    setAutoCapturing(true);
    try {
      while (state.currentPhotoIndex < state.maxPhotos) {
        if (!await captureWithCountdown(duration)) break;
        if (state.currentPhotoIndex < state.maxPhotos) await sleep(150);
      }
    } finally {
      setAutoCapturing(false);
    }
  }

  function retake(index) {
    state.capturedPhotos[index] = null;
    state.movingPhotoClip = null;
    state.currentPhotoIndex = index;
    setCaptureStatus("");
    rerender();
  }

  const captureBusy = autoCapturing || state.isCapturing;
  const waitingForPhone = step === 0 && cameraSource === "remote" && !["ready", "received"].includes(remoteStatus.state);
  const lastAvailableStep = waitingForPhone ? 0 : state.allPhotosCaptured() ? 4 : state.selectedLayout ? 2 : 1;
  const backButton = step > 0 && (
    <button className="min-h-11 rounded-lg px-2 text-left text-sm font-semibold text-stone-800 hover:bg-stone-200 disabled:opacity-50" disabled={captureBusy} onClick={() => setStep(step - 1)}>
      <span aria-hidden="true" className="mr-2">←</span>Back
    </button>
  );

  return (
    <div className="mx-auto grid min-h-screen w-full max-w-[1920px] items-start gap-2 p-2 lg:grid-cols-[clamp(11rem,15vw,14rem)_minmax(0,1fr)] lg:gap-3 lg:p-3">
      <aside className="flex min-w-0 flex-col rounded-2xl border border-booth-border bg-booth-paper p-3 lg:sticky lg:top-3 lg:h-[calc(100dvh-1.5rem)] lg:p-4">
        <div className="flex items-center justify-between gap-2 lg:block lg:border-b lg:border-booth-border lg:pb-5">
          <div>
            <h1 className="font-bold text-booth-wine lg:text-lg">YAKAP Photobooth</h1>
            <p className="text-xs font-medium text-stone-700 lg:mt-1">Annual Youth Assembly 2026</p>
          </div>
          <div className="lg:hidden">{backButton}</div>
        </div>
        <nav aria-label="Photobooth steps" className="mt-2 lg:mt-4 lg:flex-1 lg:overflow-y-auto">
          <ol className="grid grid-cols-5 gap-1 lg:grid-cols-1 lg:gap-2">
            {APP_STEPS.map((item, index) => (
              <li key={item.id}>
                <button
                  type="button"
                  aria-current={step === index ? "step" : undefined}
                  disabled={captureBusy || index > lastAvailableStep}
                  onClick={() => setStep(index)}
                  className={`min-h-10 w-full rounded-lg px-1 text-center text-xs font-semibold transition lg:min-h-12 lg:px-3 lg:text-left lg:text-sm ${step === index ? "bg-booth-wine text-white" : "text-stone-800 hover:bg-stone-200 disabled:text-stone-500 disabled:hover:bg-transparent"}`}
                >
                  {item.label}
                </button>
              </li>
            ))}
          </ol>
        </nav>
        <div className="hidden lg:block lg:border-t lg:border-booth-border lg:pt-3">{backButton}</div>
      </aside>

      <main className={step === 2 ? "min-w-0" : "min-w-0 rounded-2xl border border-booth-border bg-booth-paper p-4 sm:p-6 lg:p-8"}>
        {step === 0 && <CameraStep {...{ message, devices, state, cameraSource, setCameraSource, startLocalCamera, remoteCamera, remoteStatus, remoteSession, setCameraPreviewElement, rerender }} />}
        {step === 1 && <LayoutStep state={state} onSelect={selectLayout} onUpload={uploadTemplate} templateInputRef={templateInputRef} />}
        {step === 2 && <CaptureStep state={state} cameraSource={cameraSource} setCaptureVideoElement={setCaptureVideoElement} countdown={countdown} captureStatus={captureStatus} captureBusy={captureBusy} autoCapturing={autoCapturing} onCapture={captureWithCountdown} onAuto={startAutoCapture} onRetake={retake} onContinue={() => setStep(3)} />}
        {step === 3 && <ComposeStep state={state} canvasRef={compositionRef} onChange={rerender} slotInputRef={slotInputRef} />}
        {step === 4 && <ExportStep composition={composition} exporter={exporter} movingPhotoClip={state.movingPhotoClip} />}
        {step < 4 && step !== 2 && (
          <div className="mt-6 flex justify-end border-t border-booth-border pt-4">
            <button disabled={step + 1 > lastAvailableStep} onClick={() => setStep(step + 1)} className={boothAction}>
              Continue to {APP_STEPS[step + 1].label}
            </button>
          </div>
        )}
      </main>
    </div>
  );
}

function CameraStep({ message, devices, state, cameraSource, setCameraSource, startLocalCamera, remoteCamera, remoteStatus, remoteSession, setCameraPreviewElement, rerender }) {
  const phonePreviewReady = ["ready", "received"].includes(remoteStatus.state);
  return (
    <section className="space-y-6">
      <Header eyebrow="Step 1" title="Select Your Camera" copy={desktop ? "Use a built-in or USB webcam and check your framing before choosing a layout." : "Choose the camera source and confirm your framing before moving into layout selection."} />
      {message && <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">{message}</div>}
      {!desktop && <div className="mx-auto max-w-5xl rounded-lg border border-slate-200 bg-slate-50 p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          {["device", "remote"].map((value) => (
            <label key={value} className="flex cursor-pointer items-center gap-3 rounded-md border border-slate-300 bg-white p-3 text-sm font-semibold text-slate-800">
              <input type="radio" checked={cameraSource === value} onChange={() => setCameraSource(value)} />
              <span>{value === "device" ? "Device Camera" : "Connected Phone Camera"}</span>
            </label>
          ))}
        </div>
      </div>}
      {cameraSource === "remote" && <PhonePairing
        key={remoteSession?.cameraUrl || "new-session"}
        remoteCamera={remoteCamera}
        remoteStatus={remoteStatus}
        remoteSession={remoteSession}
        quality={state.remoteCaptureQuality}
        onQualityChange={(value) => { state.remoteCaptureQuality = value; rerender(); }}
      />}
      <div hidden={cameraSource === "remote" && !phonePreviewReady} className="mx-auto max-w-5xl overflow-hidden rounded-lg border border-slate-200 bg-slate-950 shadow-panel">
        <video ref={setCameraPreviewElement} className="aspect-video w-full object-cover" autoPlay playsInline muted />
      </div>
      {cameraSource === "device" && (
        <div className="mx-auto grid max-w-5xl gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 lg:grid-cols-[1fr_auto]">
          <select className="rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm" value={state.currentDeviceId || ""} onChange={(event) => startLocalCamera({ deviceId: { exact: event.target.value } })}>
            {devices.length ? devices.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Camera ${index + 1}`}</option>) : <option>No cameras detected</option>}
          </select>
          <div className="flex gap-2">
            <button className={buttonClasses.secondary} onClick={() => startLocalCamera({ facingMode: { ideal: "user" } })}>Front</button>
            <button className={buttonClasses.secondary} onClick={() => startLocalCamera({ facingMode: { ideal: "environment" } })}>Back</button>
            <button className={buttonClasses.secondary} onClick={() => startLocalCamera()}>Refresh</button>
          </div>
        </div>
      )}
    </section>
  );
}

function PhonePairing({ remoteCamera, remoteStatus, remoteSession, quality, onQualityChange }) {
  const qrRef = useRef(null);
  const [notice, setNotice] = useState("");
  const [qrFailed, setQrFailed] = useState(false);
  const cameraUrl = remoteSession?.cameraUrl;
  const connected = ["ready", "received"].includes(remoteStatus.state);

  useEffect(() => {
    if (!cameraUrl || connected || !qrRef.current) return;
    let active = true;
    remoteCamera.renderQr(qrRef.current).catch(() => {
      if (active) setQrFailed(true);
    });
    return () => { active = false; };
  }, [cameraUrl, connected, remoteCamera]);

  async function shareCameraLink() {
    try {
      if (navigator.share) {
        await navigator.share({ title: "YAKAP Phone Camera", url: cameraUrl });
      } else {
        await navigator.clipboard.writeText(cameraUrl);
        setNotice("Link copied. Send it to your phone and open it there.");
      }
    } catch (error) {
      if (error.name !== "AbortError") setNotice("Select and copy the camera link below.");
    }
  }

  return (
    <section className="mx-auto grid max-w-5xl gap-4 rounded-xl border border-booth-border bg-white p-4 sm:p-5">
      <div role="status">
        <h3 className="text-lg font-bold text-stone-950">{remoteStatus.label}</h3>
        <p className="mt-1 text-sm text-stone-700">{remoteStatus.message || (connected ? "Your phone camera is ready to use." : "Keep your tablet and phone on the same Wi-Fi.")}</p>
      </div>
      {cameraUrl ? (
        <>
          {!connected && <div className="grid items-center gap-4 sm:grid-cols-[auto_minmax(0,1fr)]">
            <div ref={qrRef} className="mx-auto w-fit max-w-full overflow-hidden [&_canvas]:max-w-full [&_img]:max-w-full" />
            <div className="grid min-w-0 gap-2">
              <p className="text-sm text-stone-700">{qrFailed ? "Open the camera link on your phone." : "Scan the QR code or share the link to your phone. On an iPhone, open it in Safari and tap Start Camera."}</p>
              <button className={boothAction} onClick={shareCameraLink}>{navigator.share ? "Share camera link" : "Copy camera link"}</button>
              <input aria-label="Camera link" className="w-full rounded-lg border border-booth-border px-3 py-2 text-sm" readOnly value={cameraUrl} onFocus={(event) => event.currentTarget.select()} />
              {notice && <p role="status" className="text-sm text-stone-700">{notice}</p>}
            </div>
          </div>}
          <div className="flex flex-wrap items-center gap-2">
            <button className={buttonClasses.secondary} onClick={() => remoteCamera.endSession()}>Disconnect</button>
            {!connected && <button className={buttonClasses.secondary} onClick={() => remoteCamera.regenerateSession()}>Create new link</button>}
            {connected && <label className="flex items-center gap-2 text-sm font-medium text-stone-700">
              Photo quality
              <select className="rounded-lg border border-booth-border bg-white px-3 py-2" value={quality} onChange={(event) => onQualityChange(event.target.value)}>
                <option value="standard">Standard</option>
                <option value="high">High</option>
                <option value="maximum">Maximum</option>
              </select>
            </label>}
          </div>
        </>
      ) : (
        <button className={`${boothAction} justify-self-start`} disabled={remoteStatus.state === "pairing"} onClick={() => remoteCamera.createSession()}>Connect Phone Camera</button>
      )}
    </section>
  );
}

function LayoutStep({ state, onSelect, onUpload, templateInputRef }) {
  return (
    <section className="space-y-6">
      <Header eyebrow="Step 2" title="Choose Your Layout" copy="Pick the final photo format. The number of captures updates automatically for the selected layout." />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {Object.entries(LAYOUTS).map(([key, layout]) => (
          <button key={key} onClick={() => onSelect(key)} className={`rounded-lg border bg-white p-4 text-left transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-panel ${state.selectedLayout === key ? "border-slate-950 ring-2 ring-slate-200" : "border-slate-200"}`}>
            <span className="block rounded-md border border-slate-200 bg-slate-50 p-3" dangerouslySetInnerHTML={{ __html: previewMarkup(layout.preview) }} />
            <span className="mt-3 block text-base font-bold text-slate-950">{layout.name}</span>
            <span className="mt-1 block text-sm text-slate-600">{layout.description}</span>
          </button>
        ))}
      </div>
      <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-5 text-center">
        <button className={buttonClasses.secondary} onClick={() => templateInputRef.current?.click()}>Upload Custom Template</button>
        <input ref={templateInputRef} type="file" accept="image/png" className="sr-only" onChange={(event) => onUpload(event.target.files?.[0])} />
      </div>
    </section>
  );
}

function CaptureStep({ state, cameraSource, setCaptureVideoElement, countdown, captureStatus, captureBusy, autoCapturing, onCapture, onAuto, onRetake, onContinue }) {
  const [timer, setTimer] = useState(3000);
  const capturedCount = state.capturedPhotos.filter(Boolean).length;
  const complete = state.allPhotosCaptured();

  return (
    <section aria-label="Capture photos" className="grid grid-cols-[minmax(0,1fr)_clamp(6.5rem,30vw,9rem)] items-start gap-2 sm:grid-cols-[minmax(0,1fr)_clamp(11rem,24vw,23rem)] sm:items-stretch lg:min-h-[calc(100dvh-1.5rem)] lg:gap-3">
      <div className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-booth-border bg-booth-paper">
        <div className="relative aspect-video overflow-hidden bg-stone-950 lg:min-h-80 lg:flex-1">
          <video ref={setCaptureVideoElement} className="absolute inset-0 h-full w-full object-contain" aria-label="Live camera preview" autoPlay playsInline muted />
          {countdown && <div className="absolute inset-0 grid place-items-center bg-black/45"><span className="font-display text-8xl font-bold text-white">{countdown}</span></div>}
        </div>
        <div className="px-2 pb-2 pt-3 sm:px-4">
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-3 lg:gap-5">
              <button
                type="button"
                disabled={captureBusy || complete}
                onClick={() => onCapture(timer)}
                className="flex h-14 w-14 shrink-0 flex-col items-center justify-center gap-1 rounded-full border-[3px] border-booth-paper bg-booth-wine text-[10px] font-bold leading-none text-white ring-1 ring-booth-wine transition hover:bg-brand-wine focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-booth-wine disabled:opacity-50 sm:h-[4.5rem] sm:w-[4.5rem] sm:text-[11px] lg:h-20 lg:w-20 lg:text-xs"
              >
                <span aria-hidden="true" className="relative mt-1 grid h-4 w-5 place-items-center rounded border-2 border-current before:absolute before:-top-1 before:h-1 before:w-2 before:rounded-t-sm before:bg-current after:h-1.5 after:w-1.5 after:rounded-full after:border after:border-current" />
                Take Photo
              </button>
              <button type="button" className={`${boothAction} gap-2 max-sm:px-2 max-sm:text-xs`} disabled={captureBusy || complete} onClick={() => onAuto(timer)}>
                <span aria-hidden="true" className="hidden text-xs sm:inline">▶</span>
                {autoCapturing ? "Auto Capture Running" : "Start Auto Capture"}
              </button>
            </div>
            <select aria-label="Capture timer" disabled={captureBusy} className="min-h-11 rounded-xl border border-booth-border bg-white px-3 text-sm font-medium text-stone-900 disabled:opacity-50" value={timer} onChange={(event) => setTimer(Number(event.target.value))}>
              <option value="3000">3 seconds</option>
              <option value="5000">5 seconds</option>
              <option value="10000">10 seconds</option>
            </select>
          </div>
          {state.selectedLayout === "polaroid" && cameraSource === "device" && supportsMovingPhoto() && (
            <label className="mt-3 flex items-center justify-center gap-2 text-sm text-stone-700">
              <input type="checkbox" defaultChecked={state.movingPhotoEnabled} disabled={captureBusy || complete}
                onChange={(event) => { state.movingPhotoEnabled = event.target.checked; }} />
              Record a silent 3-second Moving Photo
            </label>
          )}
          <p role="status" className="mt-1 min-h-5 text-center text-xs font-medium text-stone-600">{captureStatus}</p>
        </div>
      </div>

      <aside aria-labelledby="captured-photos-heading" className="flex min-w-0 flex-col rounded-2xl border border-booth-border bg-booth-paper p-2 sm:p-3 xl:p-5">
        <h2 id="captured-photos-heading" className="text-sm font-bold tracking-tight sm:text-base xl:text-2xl">Captured Photos</h2>
        <p aria-live="polite" className="mt-1 text-sm font-semibold text-stone-700"><span className="text-booth-wine">{capturedCount}</span> of {state.maxPhotos}</p>
        <ol aria-label="Photo slots" className={`my-3 grid grid-cols-1 gap-x-2 gap-y-3 sm:my-4 xl:gap-3 ${state.maxPhotos > 1 ? "sm:grid-cols-2" : ""}`}>
          {state.capturedPhotos.map((photo, index) => (
            <li key={index} className="min-w-0">
              {photo ? (
                <>
                  <img src={photo} alt={`Captured photo ${index + 1}`} className="aspect-square w-full rounded-xl object-cover" />
                  <button type="button" disabled={captureBusy} aria-label={`Retake photo ${index + 1}`} className="mt-1.5 min-h-9 w-full rounded-lg border border-booth-border px-1 py-1 text-xs font-semibold text-stone-800 hover:bg-stone-200 disabled:opacity-50 sm:min-h-10 xl:text-sm" onClick={() => onRetake(index)}>
                    <span aria-hidden="true" className="mr-1">↻</span>Retake
                  </button>
                </>
              ) : (
                <div aria-label={`Photo slot ${index + 1}, empty`} className={`grid aspect-square place-items-center rounded-xl border border-dashed text-sm font-semibold ${index === state.currentPhotoIndex ? "border-booth-wine bg-rose-50 text-booth-wine" : "border-stone-400 text-stone-500"}`}>
                  {index + 1}
                </div>
              )}
            </li>
          ))}
        </ol>
        <div className="mt-auto">
          <button type="button" disabled={captureBusy || !complete} className={`${boothAction} w-full gap-2 max-sm:px-2 max-sm:text-xs`} onClick={onContinue}>
            Continue to Edit <span aria-hidden="true" className="hidden sm:inline">→</span>
          </button>
        </div>
      </aside>
    </section>
  );
}

function ComposeStep({ state, canvasRef, onChange, slotInputRef }) {
  async function replaceSlot(file) {
    if (!file) return;
    state.capturedPhotos[state.selectedSlotIndex] = await fileToDataUrl(file);
    state.movingPhotoClip = null;
    onChange();
  }
  return (
    <section className="space-y-6">
      <Header eyebrow="Step 4" title="Customize Your Photos" copy="Apply subtle edits, add a message, and preview the final composition before publishing." />
      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <aside className="space-y-5 rounded-lg border border-slate-200 bg-slate-50 p-5">
          <ControlGroup title="Filter">{Object.entries(FILTERS).map(([key, filter]) => <button key={key} className={state.currentFilter === key ? buttonClasses.chipActive : buttonClasses.chip} onClick={() => { state.currentFilter = key; onChange(); }}>{filter.label}</button>)}</ControlGroup>
          <label className="block space-y-2 rounded-lg border border-slate-200 bg-white p-4"><span className="text-sm font-semibold text-slate-700">Message</span><input className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-sm" maxLength="60" value={state.photoText} onChange={(event) => { state.photoText = event.target.value; onChange(); }} /></label>
          <label className="block space-y-2 rounded-lg border border-slate-200 bg-white p-4"><span className="text-sm font-semibold text-slate-700">Text size</span><input className="w-full accent-slate-950" type="range" min="20" max="100" value={state.textSize} onChange={(event) => { state.textSize = Number(event.target.value); onChange(); }} /></label>
          <ControlGroup title="Text color">{Object.keys(TEXT_COLORS).map((key) => <button key={key} className={state.textColor === key ? buttonClasses.chipActive : buttonClasses.chip} onClick={() => { state.textColor = key; onChange(); }}>{key}</button>)}</ControlGroup>
          <input type="color" className="h-11 w-full rounded-md border border-slate-300 bg-white p-1" value={state.templateLineColor} onChange={(event) => { state.templateLineColor = event.target.value; onChange(); }} />
          <div className="flex flex-wrap gap-2 rounded-lg border border-slate-200 bg-white p-4">{FRAME_COLORS.map((color) => <button key={color} className="h-9 w-9 rounded-full border border-slate-300 shadow-sm" style={{ background: color }} onClick={() => { state.templateLineColor = color; onChange(); }} />)}</div>
          <select className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-sm" value={state.selectedSlotIndex || 0} onChange={(event) => { state.selectedSlotIndex = Number(event.target.value); onChange(); }}>{Array.from({ length: state.maxPhotos }, (_, index) => <option key={index} value={index}>Slot {index + 1}</option>)}</select>
          <button className={buttonClasses.secondary} onClick={() => slotInputRef.current?.click()}>Replace Selected Slot</button>
          <input ref={slotInputRef} className="hidden" type="file" accept="image/*" onChange={(event) => replaceSlot(event.target.files?.[0])} />
        </aside>
        <div className="flex min-h-[420px] justify-center rounded-lg border border-slate-200 bg-slate-100 p-4">
          <canvas ref={canvasRef} className="max-h-[72vh] max-w-full rounded-md bg-white shadow-panel" />
        </div>
      </div>
    </section>
  );
}

function ExportStep({ composition, exporter, movingPhotoClip }) {
  const exportCanvasRef = useRef(null);
  const statusRef = useRef(null);
  const [preview, setPreview] = useState("");
  const [movingPrint, setMovingPrint] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function renderExportCanvas() {
      const canvas = exportCanvasRef.current;
      if (!canvas) return;
      if (!composition.getActiveLayout()) {
        setError("Choose a photo layout before saving.");
        return;
      }
      try {
        await composition.render(canvas);
        if (active) setPreview(canvas.toDataURL("image/jpeg", 0.9));
      } catch {
        if (active) setError("Could not prepare the photo. Go back and check your layout and images.");
      }
    }
    renderExportCanvas();
    return () => {
      active = false;
    };
  }, [composition]);

  async function publish() {
    if (!exportCanvasRef.current) return;
    await exporter.publish(exportCanvasRef.current, statusRef.current, {});
  }

  function download(format) {
    if (!exportCanvasRef.current) return;
    exporter.download(exportCanvasRef.current, format);
  }

  return (
    <section className="space-y-6">
      <Header eyebrow="Step 5" title="Save Your Creation" copy={desktop ? "Save the finished photo to your computer or print it." : "Download the final image or publish it to Cloudinary and generate a QR code."} />
      {error && <p role="alert" className="text-sm text-rose-900">{error}</p>}
      {(desktop || movingPrint) && preview && createPortal(<img className="print-photo hidden" src={movingPrint || preview} alt="" />, document.body)}
      <canvas ref={exportCanvasRef} className="hidden" aria-hidden="true" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="rounded-lg border border-slate-200 bg-slate-100 p-4">{preview && <img src={movingPrint || preview} className="mx-auto max-h-[72vh] rounded-md bg-white shadow-panel" alt="Final photobooth output" />}</div>
        <aside className="space-y-4 rounded-lg border border-slate-200 bg-slate-50 p-5">
          {movingPhotoClip && preview && <MovingPhotoExport clip={movingPhotoClip} canvas={exportCanvasRef.current}
            composition={composition} exporter={exporter} desktop={desktop} onPrintReady={setMovingPrint} />}
          {!desktop && <button className={`${buttonClasses.primary} w-full`} disabled={!preview} onClick={publish}>Publish & Generate QR</button>}
          <button className={`${buttonClasses.primary} w-full`} disabled={!preview} onClick={() => download("png")}>{desktop ? "Save PNG" : "Download PNG"}</button>
          <button className={`${buttonClasses.primary} w-full`} disabled={!preview} onClick={() => download("jpeg")}>{desktop ? "Save JPEG" : "Download JPEG"}</button>
          {(desktop || movingPrint) && <button className={`${buttonClasses.primary} w-full`} disabled={!preview} onClick={() => window.print()}>{movingPrint ? "Print Moving Photo" : "Print Photo"}</button>}
          <button className={`${buttonClasses.secondary} w-full`} onClick={() => window.location.reload()}>Start Over</button>
          {!desktop && <div ref={statusRef}>
            <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-600">
              Downloads are ready. Publish to create a hosted QR preview link.
            </div>
          </div>}
        </aside>
      </div>
    </section>
  );
}

function PhoneCameraPage({ sessionCode }) {
  const token = new URLSearchParams(window.location.search).get("token") || "";
  const [status, setStatus] = useState(token
    ? { label: "Pair with the booth", message: "Tap Start Camera and allow camera access. Keep this page open while you take photos.", tone: "bg-amber-400" }
    : { label: "Incomplete camera link", message: "Open the full link or scan the QR code from the booth again.", tone: "bg-rose-400" });
  const [starting, setStarting] = useState(false);
  const [cameraStarted, setCameraStarted] = useState(false);
  const [countdown, setCountdown] = useState(null);
  const [mirror, setMirror] = useState(false);
  const previewRef = useRef(null);
  const streamRef = useRef(null);
  const socketRef = useRef(null);
  const webRTCRef = useRef(null);
  const facingRef = useRef("environment");

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      webRTCRef.current?.close();
      socketRef.current?.close?.();
    };
  }, []);

  async function connectCamera() {
    setStarting(true);
    try {
      await startCamera();
      setCameraStarted(true);
      setStatus({ label: "Connecting", message: "Waiting for the tablet or computer to receive live video.", tone: "bg-amber-400" });
      const socket = createSignalingService();
      bindPhoneSocket(socket);
      socketRef.current = socket;
      await socket.joinSession({ role: "camera", sessionCode, cameraToken: token, deviceName: navigator.platform || "Phone camera" });
    } catch (error) {
      setStatus({ label: "Couldn’t connect", message: error.message, tone: "bg-rose-400" });
    } finally {
      setStarting(false);
    }
  }

  function bindPhoneSocket(socket) {
    socket.on("camera-authorized", () => setStatus({ label: "Paired", message: "Waiting for the live preview on the booth.", tone: "bg-amber-400" }));
    socket.on("booth-ready", async () => {
      try {
        await ensureWebRTC().startCaller();
      } catch (error) {
        setStatus({ label: "Video connection failed", message: error.message, tone: "bg-rose-400" });
      }
    });
    socket.on("start-countdown", ({ duration = 3000, startedAt = Date.now() }) => showPhoneCountdown(duration, startedAt));
    socket.on("capture-photo", (payload) => capturePhonePhoto(payload));
    socket.on("booth-disconnected", () => setStatus({ label: "Booth disconnected", message: "Keep this page open. Reconnection will continue.", tone: "bg-amber-400" }));
    socket.on("connection-error", ({ message }) => setStatus({ label: "Connection failed", message, tone: "bg-rose-400" }));
    socket.on("status", ({ status }) => {
      if (status === "reconnecting") setStatus({ label: "Reconnecting", message: "Trying to restore the booth connection.", tone: "bg-amber-400" });
    });
  }

  async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Open this HTTPS link directly in Safari or Chrome.");
    streamRef.current?.getTracks().forEach((track) => track.stop());
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: facingRef.current }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30, max: 30 } },
    }).catch((error) => {
      if (error.name === "NotAllowedError") throw new Error("Allow camera access in your browser’s site settings, then tap Start Camera again.");
      throw error;
    });
    streamRef.current = stream;
    previewRef.current.srcObject = stream;
    webRTCRef.current?.setStream(stream);
  }

  async function switchCamera() {
    if (starting) return;
    setStarting(true);
    facingRef.current = facingRef.current === "environment" ? "user" : "environment";
    try {
      await startCamera();
    } catch (error) {
      setStatus({ label: "Camera unavailable", message: error.message, tone: "bg-rose-400" });
    } finally {
      setStarting(false);
    }
  }

  function ensureWebRTC() {
    if (webRTCRef.current) return webRTCRef.current;
    webRTCRef.current = new WebRTCService({ socket: socketRef.current, role: "camera", stream: streamRef.current });
    webRTCRef.current.on("connection-state", ({ state }) => {
      if (state === "connected") setStatus({ label: "Camera ready", message: "The booth is receiving this camera.", tone: "bg-emerald-400" });
      if (state === "failed" || state === "disconnected") setStatus({ label: "Video interrupted", message: "Tap Reconnect to try the same camera link again.", tone: "bg-amber-400" });
    });
    webRTCRef.current.on("connection-error", ({ message }) => setStatus({ label: "Video connection failed", message, tone: "bg-rose-400" }));
    return webRTCRef.current;
  }

  async function showPhoneCountdown(duration, startedAt) {
    while (Date.now() < startedAt + duration) {
      setCountdown(Math.max(1, Math.ceil((startedAt + duration - Date.now()) / 1000)));
      await sleep(100);
    }
    setCountdown("Smile");
    await sleep(350);
    setCountdown(null);
  }

  async function capturePhonePhoto({ requestId, quality = "high", duration = 3000, startedAt = Date.now() }) {
    try {
      setStatus({ label: "Capturing", message: "Hold still while the final photo is saved.", tone: "bg-amber-400" });
      await sleep(Math.max(0, startedAt + duration - Date.now()) + 150);
      const blob = await captureBlobFromVideo(previewRef.current, quality);
      const dataUrl = await blobToDataUrl(blob);
      await sendPhotoOverDataChannel(webRTCRef.current, { requestId, dataUrl, mimeType: blob.type, size: blob.size });
      setStatus({ label: "Camera ready", message: "Photo sent. Keep this page open for the next shot.", tone: "bg-emerald-400" });
    } catch (error) {
      socketRef.current.send("capture-error", { requestId, message: error.message });
      setStatus({ label: "Capture failed", message: error.message, tone: "bg-rose-400" });
    }
  }

  return (
    <main className="relative min-h-screen overflow-hidden bg-slate-950 text-white">
      <video ref={previewRef} className={`h-screen w-screen object-cover ${mirror ? "-scale-x-100" : ""}`} autoPlay playsInline muted />
      {countdown && <div className="absolute inset-0 grid place-items-center bg-slate-950/50 text-center"><div><div className="font-display text-8xl font-bold">{countdown}</div><div className="mt-2 text-lg font-semibold uppercase tracking-[0.24em] text-white/80">Countdown</div></div></div>}
      <div className="absolute inset-x-0 top-0 bg-gradient-to-b from-slate-950/80 to-transparent p-4">
        <div className="flex items-center justify-between gap-3">
          <div><p className="text-xs font-bold uppercase tracking-[0.22em] text-white/70">Phone Camera</p><h1 className="mt-1 text-lg font-bold">Session {sessionCode}</h1></div>
          <span className={`rounded-md px-3 py-2 text-xs font-bold text-slate-950 ${status.tone}`}>{status.label}</span>
        </div>
        <p role="status" className="mt-3 rounded-md bg-slate-950/55 px-3 py-2 text-sm text-white/90">{status.message}</p>
      </div>
      {!cameraStarted && token && <div className="absolute inset-0 grid place-items-center">
        <button className={boothAction} disabled={starting} onClick={connectCamera}>{starting ? "Starting camera…" : "Start Camera"}</button>
      </div>}
      {cameraStarted && <div className="absolute inset-x-0 bottom-0 grid grid-cols-4 gap-2 bg-gradient-to-t from-slate-950 via-slate-950/80 to-transparent p-4">
        <button className="rounded-md bg-white/90 px-3 py-3 text-sm font-bold text-slate-950" disabled={starting} onClick={switchCamera}>Switch</button>
        <button className="rounded-md bg-white/90 px-3 py-3 text-sm font-bold text-slate-950" onClick={() => document.documentElement.requestFullscreen?.()}>Full</button>
        <button className="rounded-md bg-white/90 px-3 py-3 text-sm font-bold text-slate-950" onClick={() => setMirror(!mirror)}>Mirror</button>
        <button className="rounded-md bg-white/90 px-3 py-3 text-sm font-bold text-slate-950" onClick={() => window.location.reload()}>Reconnect</button>
      </div>}
    </main>
  );
}

function Header({ eyebrow, title, copy }) {
  return <div className="max-w-3xl"><p className="text-xs font-bold uppercase tracking-[0.22em] text-brand-wine">{eyebrow}</p><h2 className="mt-2 text-2xl font-bold tracking-normal text-slate-950 sm:text-3xl">{title}</h2><p className="mt-2 text-sm leading-6 text-slate-600">{copy}</p></div>;
}

function ControlGroup({ title, children }) {
  return <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4"><h3 className="text-sm font-bold uppercase tracking-[0.18em] text-slate-500">{title}</h3><div className="grid grid-cols-2 gap-2">{children}</div></div>;
}

function previewMarkup(type) {
  const baseSlot = '<span class="rounded bg-brand-sky/70"></span>';
  if (type === "polaroid") return '<span class="block aspect-[4/5] bg-white p-3 shadow-sm"><span class="block h-3/4 rounded bg-brand-rose/70"></span></span>';
  if (type === "grid") return `<span class="grid aspect-square grid-cols-2 gap-1">${baseSlot.repeat(4)}</span>`;
  if (type === "sidebar") return `<span class="grid aspect-[5/4] grid-cols-[2fr_1fr] grid-rows-3 gap-1"><span class="row-span-3 rounded bg-brand-rose/70"></span>${baseSlot.repeat(3)}</span>`;
  return `<span class="grid aspect-[3/5] grid-rows-4 gap-1">${baseSlot.repeat(4)}</span>`;
}

async function sendPhotoOverDataChannel(webRTC, { requestId, dataUrl, mimeType, size }) {
  const chunkSize = 16 * 1024;
  const totalChunks = Math.ceil(dataUrl.length / chunkSize);
  await webRTC.sendDataMessage({ type: "photo-meta", requestId, mimeType, size, totalChunks });
  for (let index = 0; index < totalChunks; index += 1) {
    await webRTC.sendDataMessage({ type: "photo-chunk", requestId, index, chunk: dataUrl.slice(index * chunkSize, (index + 1) * chunkSize) });
  }
  await webRTC.sendDataMessage({ type: "photo-complete", requestId });
}

async function captureBlobFromVideo(video, quality) {
  const settings = { standard: [1600, 1200, 0.84], high: [2400, 1800, 0.9], maximum: [3200, 2400, 0.94] }[quality] || [2400, 1800, 0.9];
  const [maxW, maxH, jpegQuality] = settings;
  const scale = Math.min(1, maxW / video.videoWidth, maxH / video.videoHeight);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
  canvas.getContext("2d", { alpha: false }).drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvasToBlob(canvas, "image/jpeg", jpegQuality);
}

const canvasToBlob = (canvas, type, quality) => new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Could not encode photo.")), type, quality));
const blobToDataUrl = (blob) => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = (event) => resolve(event.target.result); reader.onerror = () => reject(new Error("Could not read photo.")); reader.readAsDataURL(blob); });
const fileToDataUrl = (file) => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = (event) => resolve(event.target.result); reader.onerror = () => reject(new Error("Could not read file.")); reader.readAsDataURL(file); });
const loadImage = (source) => new Promise((resolve, reject) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = () => reject(new Error("Unable to load image.")); image.src = source; });

async function loadPublicRuntimeConfig() {
  if (["localhost", "127.0.0.1"].includes(window.location.hostname)) return {};
  try {
    const response = await fetch("/api/runtime-config", { cache: "no-store" });
    return response.ok ? response.json() : {};
  } catch {
    return {};
  }
}

createRoot(document.querySelector("#root")).render(<App />);
