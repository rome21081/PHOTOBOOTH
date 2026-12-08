import { Camera, Matrix4, Mesh, PlaneGeometry, Scene, ShaderMaterial, VideoTexture, WebGLRenderer } from "three";
import { FILTERS } from "../utils/constants.js";

// Load MindAR's published browser bundle without rewriting its optional Node.js code.
const mindARUrl = `${import.meta.env.BASE_URL}vendor/mindar/mindar-image.prod.js`;
const { Compiler, Controller } = await import(/* @vite-ignore */ mindARUrl);

export async function preparePrintTarget(imageUrl, signal) {
  const response = await fetch(imageUrl, { signal });
  if (!response.ok) throw new Error("The printed image could not be loaded.");
  const bitmap = await createImageBitmap(await response.blob());
  try {
    const compiler = new Compiler();
    const [target] = await compiler.compileImageTargets([bitmap], () => {});
    if (!target.trackingData.some(({ points }) => points.length >= 6)) {
      throw new Error("This photo has too little detail for camera tracking.");
    }
    return compiler.exportData();
  } finally {
    bitmap.close();
  }
}

export function createPrintScanner({ mount, stream, clip, target, filter, onFound, onLost, onError }) {
  const layer = document.createElement("div");
  layer.className = "camera-layer";
  const cameraVideo = document.createElement("video");
  cameraVideo.muted = true;
  cameraVideo.playsInline = true;
  cameraVideo.srcObject = stream;
  clip.className = "clip-source";
  layer.append(cameraVideo, clip);
  mount.append(layer);

  let controller;
  let renderer;
  let observer;
  let tracked = false;
  let closed = false;
  const scene = new Scene();
  const camera = new Camera();
  const texture = new VideoTexture(clip);
  const geometry = new PlaneGeometry(1, 1);
  const material = getClipMaterial(texture, filter);
  function cropClip() {
    const ratio = clip.videoWidth / clip.videoHeight;
    if (ratio > 0) material.uniforms.crop.value = [Math.min(1, 1 / ratio), Math.min(1, ratio)];
  }
  clip.addEventListener("loadedmetadata", cropClip);
  cropClip();
  const overlay = new Mesh(geometry, material);
  overlay.matrixAutoUpdate = false;
  overlay.visible = false;
  overlay.frustumCulled = false;
  scene.add(overlay);

  function resize() {
    const width = cameraVideo.videoWidth;
    const height = cameraVideo.videoHeight;
    if (!width || !height) return;
    const cover = Math.max(mount.clientWidth / width, mount.clientHeight / height);
    layer.style.width = `${width * cover}px`;
    layer.style.height = `${height * cover}px`;
    renderer.setSize(width, height, false);
  }

  function updateTracking(worldMatrix, placement) {
    if (closed) return;
    if (worldMatrix) overlay.matrix.fromArray(worldMatrix).multiply(placement);
    overlay.visible = Boolean(worldMatrix) && clip.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;
    if (Boolean(worldMatrix) === tracked) return;
    tracked = Boolean(worldMatrix);
    if (tracked) {
      clip.currentTime = 0;
      clip.play().then(
        () => { if (!closed && tracked) onFound(); },
        () => { if (!closed && tracked) onError("Playback could not start. Tap Watch clip to replay it."); },
      );
    } else {
      clip.pause();
      onLost();
    }
  }

  function startTracking() {
    controller?.dispose();
    updateTracking(null);
    cameraVideo.width = cameraVideo.videoWidth;
    cameraVideo.height = cameraVideo.videoHeight;
    const placement = new Matrix4();
    controller = new Controller({
      inputWidth: cameraVideo.width,
      inputHeight: cameraVideo.height,
      maxTrack: 1,
      warmupTolerance: 2,
      missTolerance: 4,
      onUpdate({ type, worldMatrix }) {
        if (type === "updateMatrix") updateTracking(worldMatrix, placement);
        if (type === "processDone" && !closed) {
          if (tracked && clip.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) overlay.visible = true;
          renderer.render(scene, camera);
        }
      },
    });
    const { dimensions: [[width, height]] } = controller.addImageTargetsFromBuffer(target);
    placement.makeScale(width, height, 1).setPosition(width / 2, height / 2, 0);
    camera.projectionMatrix.fromArray(controller.getProjectionMatrix());
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    resize();
    controller.dummyRun(cameraVideo);
    controller.processVideo(cameraVideo);
  }

  function restartTracking() {
    if (closed || !controller || (cameraVideo.videoWidth === controller.inputWidth && cameraVideo.videoHeight === controller.inputHeight)) return;
    try {
      startTracking();
    } catch {
      onError("Camera tracking stopped. Close the camera and try again.");
    }
  }

  return {
    async start() {
      await cameraVideo.play();
      if (closed) return;
      renderer = new WebGLRenderer({ alpha: true, antialias: true });
      layer.append(renderer.domElement);
      startTracking();
      observer = new ResizeObserver(resize);
      observer.observe(mount);
      cameraVideo.addEventListener("resize", restartTracking);
    },
    stop() {
      closed = true;
      observer?.disconnect();
      cameraVideo.removeEventListener("resize", restartTracking);
      controller?.dispose();
      cameraVideo.pause();
      cameraVideo.srcObject = null;
      clip.pause();
      clip.removeEventListener("loadedmetadata", cropClip);
      clip.removeAttribute("src");
      clip.load();
      layer.remove();
      renderer?.dispose();
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}

function getClipMaterial(texture, filter) {
  const apply = (rgba) => {
    const pixel = Float32Array.from(rgba);
    (Object.hasOwn(FILTERS, filter) ? FILTERS[filter] : FILTERS.none).apply(pixel);
    return Array.from(pixel.slice(0, 3));
  };
  const offset = apply([0, 0, 0, 255]);
  const channels = [
    apply([1, 0, 0, 255]),
    apply([0, 1, 0, 255]),
    apply([0, 0, 1, 255]),
  ].flatMap((channel) => channel.map((value, index) => value - offset[index]));
  return new ShaderMaterial({
    uniforms: {
      footage: { value: texture },
      crop: { value: [1, 1] },
      colors: { value: channels },
      offset: { value: offset.map((value) => value / 255) },
    },
    vertexShader: `
      varying vec2 clipUv;
      void main() {
        clipUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D footage;
      uniform vec2 crop;
      uniform mat3 colors;
      uniform vec3 offset;
      varying vec2 clipUv;
      void main() {
        vec2 centered = (clipUv - 0.5) * crop + 0.5;
        vec3 pixel = texture2D(footage, centered).rgb;
        gl_FragColor = vec4(clamp(colors * pixel + offset, 0.0, 1.0), 1.0);
      }
    `,
  });
}
