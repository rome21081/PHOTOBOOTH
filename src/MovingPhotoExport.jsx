import React, { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { buildReplayUrl } from "./services/movingPhotoShare.js";
import { defaultMovingPhotoViewer, replayPageMarker } from "./services/movingPhotoViewerConfig.js";

export function MovingPhotoExport({ clip, canvas, composition, exporter, desktop, onPrintReady }) {
  const [videoUrl, setVideoUrl] = useState("");
  const [replayUrl, setReplayUrl] = useState("");
  const [status, setStatus] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [failed, setFailed] = useState(false);
  const requestRef = useRef(null);
  const uploadsRef = useRef({});
  const printCanvasRef = useRef(null);

  useEffect(() => {
    const url = URL.createObjectURL(clip);
    setVideoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [clip]);
  useEffect(() => () => requestRef.current?.abort(), []);

  async function publish() {
    if (requestRef.current) return;
    const controller = new AbortController();
    requestRef.current = controller;
    const { signal } = controller;
    const { cloudinaryService } = exporter;
    setPublishing(true);
    setFailed(false);
    setStatus("Uploading your photo and clip…");
    try {
      const viewer = import.meta.env.VITE_MOVING_PHOTO_VIEWER_URL
        || (location.protocol === "https:" ? new URL("/replay.html", location.href).href : defaultMovingPhotoViewer);
      if (new URL(viewer).protocol !== "https:") throw new Error("Set the Moving Photo viewer to a public HTTPS address.");
      const page = await fetch(viewer, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
        credentials: "omit",
      }).catch(() => null);
      if (!page?.ok || !(await page.text()).includes(replayPageMarker)) {
        throw new Error("The phone viewer is unavailable. Check your connection and that the web build is live.");
      }
      const uploads = uploadsRef.current;
      const slot = composition.getActiveLayout().slots[0];
      if (!uploads.photo) {
        const target = document.createElement("canvas");
        target.width = target.height = 480;
        target.getContext("2d").drawImage(canvas, slot.x, slot.y, slot.width, slot.height, 0, 0, 480, 480);
        const photo = await new Promise((resolve) => target.toBlob(resolve, "image/jpeg", 0.94));
        if (!photo) throw new Error("Could not prepare the image for scanning.");
        uploads.photo = await cloudinaryService.uploadBlob(photo, {
          filename: "moving-photo.jpg", tags: ["photobooth", "moving-photo"], signal,
        });
      }
      if (!uploads.video) {
        uploads.video = await cloudinaryService.uploadBlob(clip, {
          filename: `moving-photo.${clipExtension(clip)}`, tags: ["photobooth", "moving-photo"], resourceType: "video", signal,
        });
      }
      const url = buildReplayUrl(viewer, cloudinaryService.config.cloudName, uploads.photo, uploads.video, composition.state.currentFilter);
      const print = await makeMovingPrint(canvas, url);
      if (signal.aborted) return;
      printCanvasRef.current = print;
      onPrintReady(print.toDataURL("image/png"));
      setReplayUrl(url);
      setStatus("Moving Photo ready to print.");
    } catch (error) {
      if (signal.aborted) return;
      setFailed(true);
      setStatus(`Could not publish the Moving Photo. ${error.message}`);
    } finally {
      requestRef.current = null;
      if (!signal.aborted) setPublishing(false);
    }
  }

  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="font-semibold text-slate-900">Moving Photo</h2>
      {videoUrl && <video className="mx-auto aspect-square w-full max-w-52 rounded-md bg-slate-950 object-cover"
        src={videoUrl} aria-label="Three-second camera replay" controls muted playsInline />}
      <button type="button" className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-sm font-semibold"
        onClick={() => exporter.downloadBlob(clip, `moving-photo.${clipExtension(clip)}`)}>Save 3-second clip</button>
      {replayUrl ? <>
        {!desktop && <a className="block text-sm font-semibold underline" href={replayUrl} target="_blank" rel="noreferrer">Open phone viewer</a>}
        <button type="button" className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-sm font-semibold"
          onClick={() => exporter.download(printCanvasRef.current, "png")}>Save scan-ready print</button>
      </> : <>
        <p className="text-xs text-slate-600">Publishing uses internet and uploads the photo and silent clip. Anyone with the print’s QR link can open the replay.</p>
        <button type="button" disabled={publishing}
          className="w-full rounded-md bg-booth-wine px-3 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          onClick={publish}>{publishing ? "Publishing…" : "Publish Moving Photo"}</button>
      </>}
      {status && <p role={failed ? "alert" : "status"} className={failed ? "text-xs text-rose-900" : "text-xs text-slate-600"}>{status}</p>}
    </div>
  );
}

function clipExtension(clip) {
  return clip.type.startsWith("video/mp4") ? "mp4" : "webm";
}

async function makeMovingPrint(photo, replayUrl) {
  const qr = document.createElement("canvas");
  await QRCode.toCanvas(qr, replayUrl, { errorCorrectionLevel: "M", margin: 4, scale: 4 });
  const print = document.createElement("canvas");
  print.width = photo.width;
  print.height = photo.height + qr.height + 30;
  const ctx = print.getContext("2d");
  ctx.fillStyle = "#FAFAFA";
  ctx.fillRect(0, 0, print.width, print.height);
  ctx.drawImage(photo, 0, 0);
  ctx.drawImage(qr, Math.round((print.width - qr.width) / 2), photo.height);
  ctx.fillStyle = "#292524";
  ctx.font = "600 20px Inter, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("Scan to bring this photo to life", print.width / 2, print.height - 15);
  return print;
}
