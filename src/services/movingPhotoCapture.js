export const movingPhotoDuration = 3000;

const videoTypes = ["video/webm;codecs=vp8", "video/webm", "video/mp4"];

export function supportsMovingPhoto() {
  return typeof MediaRecorder !== "undefined" && videoTypes.some((type) => MediaRecorder.isTypeSupported(type));
}

export function recordMovingPhoto(cameraStream) {
  const track = cameraStream?.getVideoTracks().find((item) => item.readyState === "live");
  const mimeType = videoTypes.find((type) => MediaRecorder.isTypeSupported(type));
  if (!track || !mimeType) throw new Error("A live webcam and video recording support are required.");

  const recorder = new MediaRecorder(new MediaStream([track]), { mimeType, videoBitsPerSecond: 2_500_000 });
  const chunks = [];
  const clip = new Promise((resolve) => {
    recorder.ondataavailable = ({ data }) => {
      if (data.size) chunks.push(data);
    };
    recorder.onstop = () => resolve(chunks.length ? new Blob(chunks, { type: recorder.mimeType }) : null);
    recorder.onerror = () => resolve(null);
  });
  recorder.start();
  return {
    clip,
    stop() {
      if (recorder.state !== "inactive") recorder.stop();
    },
  };
}
