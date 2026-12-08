export class CloudinaryService {
  constructor(config = {}) {
    this.config = {
      cloudName: config.cloudName ?? "",
      uploadPreset: config.uploadPreset ?? "",
      folder: config.folder ?? "photobooth",
      logoPublicId: config.logoPublicId ?? "",
    };
  }

  validate() {
    if (!this.config.cloudName) {
      return { valid: false, message: "Cloudinary cloud name is missing." };
    }

    if (!this.config.uploadPreset) {
      return { valid: false, message: "Cloudinary unsigned upload preset is missing." };
    }

    return { valid: true, message: "Cloudinary is configured." };
  }

  async uploadCanvas(canvas, options = {}) {
    const validation = this.validate();
    if (!validation.valid) throw new Error(validation.message);

    const blob = await this.canvasToBlob(canvas);
    return this.uploadBlob(blob, {
      filename: options.filename ?? `photobooth-${Date.now()}.png`,
      tags: options.tags ?? ["photobooth"],
    });
  }

  async uploadBlob(blob, { filename, tags = [], resourceType = "image", signal } = {}) {
    const validation = this.validate();
    if (!validation.valid) throw new Error(validation.message);
    const formData = new FormData();
    formData.append("file", blob, filename);
    formData.append("upload_preset", this.config.uploadPreset);
    formData.append("folder", this.config.folder);
    formData.append("tags", tags.join(","));

    const url = resourceType === "video" ? this.endpoint.replace("/image/upload", "/video/upload") : this.endpoint;
    const response = await fetch(url, {
      method: "POST",
      body: formData,
      signal,
    });
    const data = await this.parseJson(response);

    if (!response.ok) {
      throw new Error(data?.error?.message ?? "Cloudinary upload failed.");
    }

    if (!data.secure_url) {
      throw new Error("Cloudinary did not return a secure URL.");
    }

    return {
      publicId: data.public_id,
      secureUrl: data.secure_url,
      format: data.format,
      version: data.version,
      width: data.width,
      height: data.height,
      bytes: data.bytes,
    };
  }

  buildTransformedUrl(upload, options = {}) {
    if (!upload?.publicId) throw new Error("Cloudinary public ID is missing.");

    const transformations = [
      "f_auto,q_auto:good,dpr_auto,c_limit,w_1800",
      this.getStyleTransformation(options.stylePreset),
      this.getFrameTransformation(options.frameTheme),
      this.getTextOverlayTransformation(options.overlayText),
      this.getTextWatermarkTransformation(options.watermarkText),
      this.getLogoWatermarkTransformation(options.logoPublicId ?? this.config.logoPublicId),
    ].filter(Boolean);
    const version = upload.version ? `v${upload.version}/` : "";
    const publicId = upload.publicId.split("/").map(encodeURIComponent).join("/");
    const format = upload.format || "png";

    return `https://res.cloudinary.com/${this.config.cloudName}/image/upload/${transformations.join("/")}/${version}${publicId}.${format}`;
  }

  getStyleTransformation(stylePreset = "clean") {
    const presets = {
      clean: "e_sharpen:50",
      warm: "e_vibrance:18,e_saturation:10,e_contrast:6",
      soft: "e_brightness:4,e_saturation:8,e_sharpen:25",
      cinematic: "e_contrast:16,e_vignette:22,e_saturation:-8",
      mono: "e_grayscale,e_contrast:14",
    };

    return presets[stylePreset] ?? presets.clean;
  }

  getFrameTransformation(frameTheme = "white") {
    const frames = {
      white: "bo_10px_solid_rgb:ffffff",
      charcoal: "bo_10px_solid_rgb:111827",
      rose: "bo_10px_solid_rgb:be123c",
      none: "",
    };

    return frames[frameTheme] ?? frames.white;
  }

  getTextOverlayTransformation(text) {
    const cleanText = normalizeText(text, 80);
    if (!cleanText) return "";

    return [
      `l_text:Arial_64_bold:${encodeCloudinaryText(cleanText)}`,
      "co_white",
      "c_fit,w_1200",
      "g_south,y_86",
    ].join(",");
  }

  getTextWatermarkTransformation(text) {
    const cleanText = normalizeText(text, 42);
    if (!cleanText) return "";

    return [
      `l_text:Arial_30_bold:${encodeCloudinaryText(cleanText)}`,
      "co_white,o_72",
      "g_north_east,x_42,y_42",
    ].join(",");
  }

  getLogoWatermarkTransformation(publicId) {
    const cleanPublicId = normalizePublicId(publicId);
    if (!cleanPublicId) return "";

    return `l_${cleanPublicId},w_150,o_82,g_north_west,x_42,y_42`;
  }

  async canvasToBlob(canvas) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error("Could not export the final image."));
        },
        "image/png",
        1,
      );
    });
  }

  async parseJson(response) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }

  get endpoint() {
    return `https://api.cloudinary.com/v1_1/${this.config.cloudName}/image/upload`;
  }
}

const normalizeText = (text = "", maxLength) => text.trim().replace(/\s+/g, " ").slice(0, maxLength);

const encodeCloudinaryText = (text) =>
  encodeURIComponent(text)
    .replace(/%2C/g, "%252C")
    .replace(/%2F/g, "%252F");

const normalizePublicId = (publicId = "") =>
  publicId
    .trim()
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/\//g, ":");
