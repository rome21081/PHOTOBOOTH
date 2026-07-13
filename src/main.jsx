import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./config.js";
import { LAYOUTS, APP_STEPS, FILTERS, FRAME_COLORS, TEXT_COLORS } from "./utils/constants.js";
import { PhotoboothState } from "./utils/PhotoboothState.js";
import { QRService } from "./services/qrService.js";
import { RemoteCameraService } from "./services/RemoteCameraService.js";
import { CompositionService } from "./services/CompositionService.js";
import { CloudinaryService } from "./services/cloudinaryService.js";
import { ExportService } from "./services/exportService.js";
import { createSignalingService } from "./services/SignalingService.js";
import { WebRTCService } from "./services/WebRTCService.js";
import { sleep } from "./utils/dom.js";

const buttonClasses = {
  primary: "inline-flex min-h-11 items-center justify-center rounded-md bg-slate-950 px-5 py-3 text-sm font-semibold text-white shadow-panel transition hover:-translate-y-0.5 hover:bg-slate-800 focus:outline-none focus:ring-4 focus:ring-slate-300 disabled:translate-y-0 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 disabled:shadow-none",
  secondary: "inline-flex min-h-11 items-center justify-center rounded-md border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50 focus:outline-none focus:ring-4 focus:ring-slate-200",
  chip: "rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-slate-50",
  chipActive: "rounded-md border border-slate-950 bg-slate-950 px-3 py-2.5 text-sm font-semibold text-white shadow-sm",
};

const runtimeConfig = window.PHOTOBOOTH_RUNTIME_CONFIG ?? {};
const userConfig = window.PHOTOBOOTH_CONFIG ?? {};
const publicRuntimeConfig = await loadPublicRuntimeConfig();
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
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [devices, setDevices] = useState([]);
  const [cameraSource, setCameraSource] = useState("device");
  const [remoteStatus, setRemoteStatus] = useState({ label: "Waiting for phone", message: "No phone camera session has been created." });
  const [remoteSession, setRemoteSession] = useState(null);
  const [captureStatus, setCaptureStatus] = useState("");
  const [countdown, setCountdown] = useState(null);
  const [publishHtml, setPublishHtml] = useState("");
  const cameraPreviewRef = useRef(null);
  const captureVideoRef = useRef(null);
  const qrRef = useRef(null);
  const compositionRef = useRef(null);
  const exportPreviewRef = useRef(null);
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
    remoteCamera.on("session", async (details) => {
      setRemoteSession(details);
      setRemoteStatus({ label: "Waiting for phone", message: "Scan the QR code with the phone camera browser." });
    });
    remoteCamera.on("state-change", ({ label, message, deviceName }) => {
      setRemoteStatus({ label, message: message || (deviceName ? `Connected device: ${deviceName}` : "Waiting for the phone to connect.") });
    });
    return () => remoteCamera.endSession();
  }, [remoteCamera]);

  useEffect(() => {
    if (remoteSession && qrRef.current) remoteCamera.renderQr(qrRef.current);
  }, [remoteSession, remoteCamera]);

  useEffect(() => {
    if (cameraSource === "device") startLocalCamera();
    if (cameraSource === "remote") stopLocalCamera();
    return () => {};
  }, [cameraSource]);

  useEffect(() => {
    if (step === 3 && compositionRef.current) composition.render(compositionRef.current);
    if (step === 4 && compositionRef.current && exportPreviewRef.current) exporter.preparePreview(compositionRef.current, exportPreviewRef.current);
  });

  async function startLocalCamera(constraints = {}) {
    if (!navigator.mediaDevices?.getUserMedia) {
      setMessage("Camera unavailable. Use a modern browser with camera support.");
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
    if (state.isCapturing || state.currentPhotoIndex >= state.maxPhotos) return;
    state.isCapturing = true;
    const remotePromise = cameraSource === "remote"
      ? remoteCamera.capture({ duration, quality: state.remoteCaptureQuality })
      : null;
    for (let second = duration / 1000; second > 0; second -= 1) {
      setCountdown(second);
      await sleep(1000);
    }
    setCountdown(null);
    if (remotePromise) {
      await applyCapturedPhoto(await remotePromise);
    } else {
      await captureLocalPhoto();
    }
    state.isCapturing = false;
    rerender();
  }

  async function captureLocalPhoto() {
    const video = captureVideoRef.current;
    if (!video?.videoWidth) {
      setCaptureStatus("Camera is still warming up.");
      return;
    }
    const scale = Math.min(1, 1600 / video.videoWidth, 1200 / video.videoHeight);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d", { alpha: false }).drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await canvasToBlob(canvas, "image/jpeg", 0.86);
    await applyCapturedPhoto(URL.createObjectURL(blob));
  }

  async function applyCapturedPhoto(source) {
    const index = state.currentPhotoIndex;
    state.capturedPhotos[index] = source;
    state.currentPhotoIndex += 1;
    setCaptureStatus(state.allPhotosCaptured() ? "All photos captured. Ready to continue." : "Photo captured.");
  }

  async function startAutoCapture(duration) {
    while (state.currentPhotoIndex < state.maxPhotos && !state.isCapturing) {
      await captureWithCountdown(duration);
      await sleep(150);
    }
  }

  function retake(index) {
    state.capturedPhotos[index] = null;
    state.currentPhotoIndex = index;
    setCaptureStatus("");
    rerender();
  }

  const canContinue = step === 0 ? true : step === 1 ? Boolean(state.selectedLayout) : step === 2 ? state.allPhotosCaptured() : true;
  const nextDisabled = (step === 1 && !state.selectedLayout) || (step === 2 && !state.allPhotosCaptured());

  return (
    <div className="mx-auto min-h-screen w-full max-w-[1440px] px-3 py-3 sm:px-5 sm:py-5 lg:px-6">
      <div className="grid min-h-[calc(100vh-1.5rem)] gap-3 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-5">
        <aside className={`fixed inset-y-0 left-0 z-40 flex w-[min(86vw,320px)] ${sidebarOpen ? "" : "-translate-x-full"} flex-col border-r border-white/15 bg-white/95 p-4 shadow-2xl backdrop-blur-xl transition-transform duration-300 lg:sticky lg:top-5 lg:h-[calc(100vh-2.5rem)] lg:w-auto lg:translate-x-0 lg:rounded-lg lg:border lg:border-white/60 lg:shadow-panel`}>
          <div className="border-b border-slate-200 pb-4">
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-brand-wine">YAKAP Photobooth</p>
            <h1 className="mt-2 font-display text-xl font-bold leading-tight text-slate-950">ANNUAL YOUTH ASSEMBLY 2026</h1>
            <p className="mt-2 text-sm leading-5 text-slate-600">Create a polished event keepsake in five focused steps.</p>
          </div>
          <ol className="mt-4 flex-1 space-y-2 overflow-y-auto">
            {APP_STEPS.map((item, index) => (
              <li key={item.id}>
                <button type="button" onClick={() => setStep(index)} className={`flex w-full items-center gap-3 rounded-md border px-3 py-3 text-left text-sm font-semibold ${step === index ? "border-slate-950 bg-slate-950 text-white" : "border-slate-200 bg-white text-slate-600"}`}>
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-slate-100 text-xs text-slate-700">{index + 1}</span>
                  {item.label}
                </button>
              </li>
            ))}
          </ol>
          <div className="space-y-3 border-t border-slate-200 pt-4">
            {step < APP_STEPS.length - 1 && <button disabled={nextDisabled} onClick={() => setStep(Math.min(step + 1, 4))} className={`${buttonClasses.primary} w-full`}>{step === 4 ? "Finished" : `Continue to ${APP_STEPS[step + 1].label}`}</button>}
            {step > 0 && <button onClick={() => setStep(Math.max(step - 1, 0))} className={`${buttonClasses.secondary} w-full`}>Back</button>}
          </div>
        </aside>

        <div className="min-w-0">
          <header className="mb-3 rounded-lg border border-white/60 bg-white/95 px-4 py-3 shadow-panel backdrop-blur-xl sm:px-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.22em] text-brand-wine">NORTHEAST LUZON PHILIPPINES ANNUAL CONFERENCE</p>
                <h2 className="mt-1 text-lg font-bold text-slate-950 sm:text-xl">Photobooth Studio</h2>
              </div>
              <button className={`${buttonClasses.secondary} lg:hidden`} onClick={() => setSidebarOpen(!sidebarOpen)}>Menu</button>
            </div>
          </header>
          <main className="rounded-lg border border-white/60 bg-white/95 p-4 shadow-panel backdrop-blur-xl sm:p-6 lg:p-8">
            {step === 0 && <CameraStep {...{ message, devices, state, cameraSource, setCameraSource, startLocalCamera, remoteCamera, remoteStatus, remoteSession, qrRef, setCameraPreviewElement, rerender }} />}
            {step === 1 && <LayoutStep state={state} onSelect={selectLayout} onUpload={uploadTemplate} templateInputRef={templateInputRef} />}
            {step === 2 && <CaptureStep state={state} setCaptureVideoElement={setCaptureVideoElement} countdown={countdown} captureStatus={captureStatus} onCapture={captureWithCountdown} onAuto={startAutoCapture} onRetake={retake} />}
            {step === 3 && <ComposeStep state={state} canvasRef={compositionRef} onChange={rerender} slotInputRef={slotInputRef} />}
            {step === 4 && <ExportStep composition={composition} previewRef={exportPreviewRef} exporter={exporter} publishHtml={publishHtml} setPublishHtml={setPublishHtml} />}
          </main>
        </div>
      </div>
    </div>
  );
}

function CameraStep({ message, devices, state, cameraSource, setCameraSource, startLocalCamera, remoteCamera, remoteStatus, remoteSession, qrRef, setCameraPreviewElement, rerender }) {
  return (
    <section className="space-y-6">
      <Header eyebrow="Step 1" title="Select Your Camera" copy="Choose the camera source and confirm your framing before moving into layout selection." />
      {message && <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">{message}</div>}
      <div className="mx-auto max-w-5xl rounded-lg border border-slate-200 bg-slate-50 p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          {["device", "remote"].map((value) => (
            <label key={value} className="flex cursor-pointer items-center gap-3 rounded-md border border-slate-300 bg-white p-3 text-sm font-semibold text-slate-800">
              <input type="radio" checked={cameraSource === value} onChange={() => setCameraSource(value)} />
              <span>{value === "device" ? "Device Camera" : "Connected Phone Camera"}</span>
            </label>
          ))}
        </div>
      </div>
      <div className="mx-auto max-w-5xl overflow-hidden rounded-lg border border-slate-200 bg-slate-950 shadow-panel">
        <video ref={setCameraPreviewElement} className="aspect-video w-full object-cover" autoPlay playsInline muted />
      </div>
      {cameraSource === "device" ? (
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
      ) : (
        <div className="mx-auto max-w-5xl space-y-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
          <div className="flex flex-wrap justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-950">Connect Phone Camera</h3>
              <p className="mt-1 text-sm text-slate-600">Create a private session, scan the QR code on your phone, then keep the phone page open during capture.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button className={buttonClasses.primary} onClick={() => remoteCamera.createSession()}>Connect Phone Camera</button>
              <button className={buttonClasses.secondary} onClick={() => remoteCamera.regenerateSession()}>Reconnect</button>
              <button className={buttonClasses.secondary} onClick={() => remoteCamera.endSession()}>Disconnect</button>
            </div>
          </div>
          <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
            <div ref={qrRef} className="grid min-h-72 place-items-center rounded-lg border border-dashed border-slate-300 bg-white p-4 text-center text-sm text-slate-500">Create a session to generate a QR code.</div>
            <div className="space-y-3">
              <div className="rounded-lg border border-slate-200 bg-white p-4">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand-wine">Connection status</p>
                <p className="mt-2 text-lg font-bold text-slate-950">{remoteStatus.label}</p>
                <p className="mt-1 text-sm text-slate-600">{remoteStatus.message}</p>
              </div>
              <input className="w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm" readOnly value={remoteSession?.sessionCode || ""} placeholder="Session code" />
              <select className="w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm" value={state.remoteCaptureQuality} onChange={(event) => { state.remoteCaptureQuality = event.target.value; rerender(); }}>
                <option value="standard">Standard</option>
                <option value="high">High</option>
                <option value="maximum">Maximum</option>
              </select>
              <div className="flex gap-2">
                <input className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm" readOnly value={remoteSession?.cameraUrl || ""} placeholder="Camera link" />
                <button className={buttonClasses.secondary} onClick={() => navigator.clipboard?.writeText(remoteSession?.cameraUrl || "")}>Copy</button>
              </div>
            </div>
          </div>
        </div>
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

function CaptureStep({ state, setCaptureVideoElement, countdown, captureStatus, onCapture, onAuto, onRetake }) {
  const [timer, setTimer] = useState(3000);
  return (
    <section className="space-y-6">
      <Header eyebrow="Step 3" title="Capture Your Photos" copy="Use the shutter for one-by-one capture or start auto capture with a comfortable timer." />
      <div className="mx-auto max-w-5xl overflow-hidden rounded-lg border border-slate-200 bg-slate-950 shadow-panel">
        <div className="relative">
          <video ref={setCaptureVideoElement} className="aspect-video w-full object-cover" autoPlay playsInline muted />
          {countdown && <div className="absolute inset-0 grid place-items-center bg-slate-950/70"><span className="font-display text-8xl font-bold text-white">{countdown}</span></div>}
        </div>
      </div>
      <div className="flex flex-col items-center gap-4">
        <button onClick={() => onCapture(timer)} className="h-20 w-20 rounded-full border-4 border-white bg-slate-950 shadow-panel outline outline-4 outline-slate-200 transition hover:scale-105 hover:bg-slate-800" aria-label="Capture photo" />
        <div className="flex flex-wrap items-center justify-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <select className="rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm" value={timer} onChange={(event) => setTimer(Number(event.target.value))}>
            <option value="3000">3 seconds</option>
            <option value="5000">5 seconds</option>
            <option value="10000">10 seconds</option>
          </select>
          <button className={buttonClasses.secondary} onClick={() => onAuto(timer)}>Start Auto Capture</button>
        </div>
        <div className="min-h-5 text-center text-sm font-medium text-slate-600">{captureStatus}</div>
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        {Array.from({ length: state.maxPhotos }, (_, index) => (
          <div key={index} className={`relative h-24 w-32 overflow-hidden rounded-md border bg-slate-100 shadow-sm ${state.capturedPhotos[index] ? "border-emerald-500 ring-2 ring-emerald-100" : "border-slate-200"}`}>
            {state.capturedPhotos[index] && <img src={state.capturedPhotos[index]} alt="" className="h-full w-full object-cover" />}
            <span className="absolute left-2 top-2 grid h-7 w-7 place-items-center rounded-full bg-slate-950 text-xs font-bold text-white">{index + 1}</span>
            {state.capturedPhotos[index] && <button className="absolute bottom-2 right-2 rounded-full bg-white px-2 py-1 text-xs font-bold text-slate-950 shadow" onClick={() => onRetake(index)}>Retake</button>}
          </div>
        ))}
      </div>
    </section>
  );
}

function ComposeStep({ state, canvasRef, onChange, slotInputRef }) {
  async function replaceSlot(file) {
    if (!file) return;
    state.capturedPhotos[state.selectedSlotIndex] = await fileToDataUrl(file);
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

function ExportStep({ composition, previewRef, exporter, publishHtml, setPublishHtml }) {
  const exportCanvasRef = useRef(null);
  const statusRef = useRef(null);

  useEffect(() => {
    let active = true;
    async function renderExportCanvas() {
      if (!exportCanvasRef.current || !previewRef.current) return;
      await composition.render(exportCanvasRef.current);
      if (!active) return;
      exporter.preparePreview(exportCanvasRef.current, previewRef.current);
    }
    renderExportCanvas();
    return () => {
      active = false;
    };
  }, [composition, exporter, previewRef]);

  async function publish() {
    if (!exportCanvasRef.current) return;
    await exporter.publish(exportCanvasRef.current, statusRef.current, {});
    setPublishHtml(statusRef.current.innerHTML);
  }

  function download(format) {
    if (!exportCanvasRef.current) return;
    exporter.download(exportCanvasRef.current, format);
  }

  return (
    <section className="space-y-6">
      <Header eyebrow="Step 5" title="Save Your Creation" copy="Download the final image or publish it to Cloudinary and generate a QR code." />
      <canvas ref={exportCanvasRef} className="hidden" aria-hidden="true" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="rounded-lg border border-slate-200 bg-slate-100 p-4"><img ref={previewRef} className="mx-auto max-h-[72vh] rounded-md bg-white shadow-panel" alt="Final photobooth output" /></div>
        <aside className="space-y-4 rounded-lg border border-slate-200 bg-slate-50 p-5">
          <button className={`${buttonClasses.primary} w-full`} onClick={publish}>Publish & Generate QR</button>
          <button className={`${buttonClasses.primary} w-full`} onClick={() => download("png")}>Download PNG</button>
          <button className={`${buttonClasses.primary} w-full`} onClick={() => download("jpeg")}>Download JPEG</button>
          <button className={`${buttonClasses.secondary} w-full`} onClick={() => window.location.reload()}>Start Over</button>
          <div ref={statusRef} dangerouslySetInnerHTML={{ __html: publishHtml || '<div class="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-600">Downloads are ready. Publish to create a hosted QR preview link.</div>' }} />
        </aside>
      </div>
    </section>
  );
}

function PhoneCameraPage({ sessionCode }) {
  const token = new URLSearchParams(window.location.search).get("token") || "";
  const [status, setStatus] = useState({ label: "Connecting", message: "Connecting to booth", tone: "bg-amber-400" });
  const [countdown, setCountdown] = useState(null);
  const [mirror, setMirror] = useState(false);
  const previewRef = useRef(null);
  const streamRef = useRef(null);
  const socketRef = useRef(null);
  const webRTCRef = useRef(null);
  const facingRef = useRef("environment");

  useEffect(() => {
    let active = true;
    async function boot() {
      socketRef.current = createSignalingService();
      bindPhoneSocket(socketRef.current);
      await startCamera();
      socketRef.current.joinSession({ role: "camera", sessionCode, cameraToken: token, deviceName: navigator.platform || "Phone camera" });
    }
    boot();
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      active = false;
      window.removeEventListener("beforeunload", beforeUnload);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      webRTCRef.current?.close();
      socketRef.current?.close?.();
    };
  }, [sessionCode, token]);

  function beforeUnload(event) {
    event.preventDefault();
    event.returnValue = "";
  }

  function bindPhoneSocket(socket) {
    socket.on("camera-authorized", () => setStatus({ label: "Connected", message: "Waiting for booth preview.", tone: "bg-emerald-400" }));
    socket.on("booth-ready", async () => {
      await ensureWebRTC();
      await webRTCRef.current.startCaller();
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
    try {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: facingRef.current }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30, max: 30 } },
      });
      streamRef.current = stream;
      previewRef.current.srcObject = stream;
      webRTCRef.current?.setStream(stream);
      setStatus({ label: "Camera ready", message: "Live preview is active.", tone: "bg-emerald-400" });
    } catch (error) {
      setStatus({ label: "Camera permission required", message: error.message, tone: "bg-rose-400" });
    }
  }

  async function ensureWebRTC() {
    if (webRTCRef.current) return;
    webRTCRef.current = new WebRTCService({ socket: socketRef.current, role: "camera", stream: streamRef.current });
    webRTCRef.current.on("connection-state", ({ state }) => {
      if (state === "connected") setStatus({ label: "Camera ready", message: "The booth is receiving this camera.", tone: "bg-emerald-400" });
      if (state === "failed" || state === "disconnected") setStatus({ label: "Reconnecting", message: "The WebRTC stream was interrupted.", tone: "bg-amber-400" });
    });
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
      await sendPhotoOverDataChannel(webRTCRef.current, { requestId, dataUrl, mimeType: blob.type, size: blob.size, socket: socketRef.current });
      socketRef.current.send("photo-received", { requestId, mimeType: blob.type, size: blob.size });
      setStatus({ label: "Sending photo", message: "The booth received the high-quality capture.", tone: "bg-emerald-400" });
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
        <p className="mt-3 rounded-md bg-slate-950/55 px-3 py-2 text-sm text-white/90">{status.message}</p>
      </div>
      <div className="absolute inset-x-0 bottom-0 grid grid-cols-4 gap-2 bg-gradient-to-t from-slate-950 via-slate-950/80 to-transparent p-4">
        <button className="rounded-md bg-white/90 px-3 py-3 text-sm font-bold text-slate-950" onClick={() => { facingRef.current = facingRef.current === "environment" ? "user" : "environment"; startCamera(); }}>Switch</button>
        <button className="rounded-md bg-white/90 px-3 py-3 text-sm font-bold text-slate-950" onClick={() => document.documentElement.requestFullscreen?.()}>Full</button>
        <button className="rounded-md bg-white/90 px-3 py-3 text-sm font-bold text-slate-950" onClick={() => setMirror(!mirror)}>Mirror</button>
        <button className="rounded-md bg-white/90 px-3 py-3 text-sm font-bold text-slate-950" onClick={() => socketRef.current?.joinSession({ role: "camera", sessionCode, cameraToken: token })}>Reconnect</button>
      </div>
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

async function sendPhotoOverDataChannel(webRTC, { requestId, dataUrl, mimeType, size, socket }) {
  const chunkSize = 16 * 1024;
  const totalChunks = Math.ceil(dataUrl.length / chunkSize);
  await webRTC.sendDataMessage({ type: "photo-meta", requestId, mimeType, size, totalChunks });
  for (let index = 0; index < totalChunks; index += 1) {
    await webRTC.sendDataMessage({ type: "photo-chunk", requestId, index, chunk: dataUrl.slice(index * chunkSize, (index + 1) * chunkSize) });
    if (index % 8 === 0) socket.send("photo-upload-progress", { requestId, progress: Math.round(((index + 1) / totalChunks) * 100) });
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
