const cloudinaryOrigin = "https://res.cloudinary.com";
const cloudNamePattern = /^[a-z0-9-]+$/;
const assetPattern = /^[a-z0-9_/-]+\.[a-z0-9]+$/i;

export function buildReplayUrl(viewerUrl, cloudName, photo, video, filter) {
  const url = new URL(viewerUrl);
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error("The Moving Photo viewer needs a public HTTPS address.");
  }
  const imageAsset = getAssetPath(photo.secureUrl, cloudName, "image");
  const videoAsset = getAssetPath(video.secureUrl, cloudName, "video");
  const params = new URLSearchParams({ c: cloudName, i: imageAsset, v: videoAsset });
  if (filter !== "none") params.set("f", filter);
  url.hash = params.toString();
  return url.href;
}

export function readReplayUrl(hash) {
  const params = new URLSearchParams(hash.slice(1));
  const cloudName = params.get("c") ?? "";
  const image = params.get("i") ?? "";
  const video = params.get("v") ?? "";
  if (!cloudNamePattern.test(cloudName) || !assetPattern.test(image) || !assetPattern.test(video)) return null;
  const cloud = `${cloudinaryOrigin}/${cloudName}`;
  const mp4 = video.replace(/\.[a-z0-9]+$/i, ".mp4");
  return {
    imageUrl: `${cloud}/image/upload/${image}`,
    videoUrl: `${cloud}/video/upload/c_limit,w_960,h_960,vc_h264,f_mp4/${mp4}`,
    filter: params.get("f") ?? "none",
  };
}

function getAssetPath(value, cloudName, resourceType) {
  const url = new URL(value);
  const prefix = `/${cloudName}/${resourceType}/upload/`;
  const asset = url.pathname.slice(prefix.length);
  if (!cloudNamePattern.test(cloudName) || url.origin !== cloudinaryOrigin
    || !url.pathname.startsWith(prefix) || !assetPattern.test(asset)) {
    throw new Error("Cloudinary returned an unsupported Moving Photo address.");
  }
  return asset;
}
