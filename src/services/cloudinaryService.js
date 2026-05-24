export class CloudinaryService {
  constructor(config = {}) {
    this.config = {
      cloudName: config.cloudName ?? "",
      uploadPreset: config.uploadPreset ?? "",
      folder: config.folder ?? "photobooth",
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

  async uploadBlob(blob, { filename, tags = [] } = {}) {
    const formData = new FormData();
    formData.append("file", blob, filename);
    formData.append("upload_preset", this.config.uploadPreset);
    formData.append("folder", this.config.folder);
    formData.append("tags", tags.join(","));

    const response = await fetch(this.endpoint, {
      method: "POST",
      body: formData,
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
      width: data.width,
      height: data.height,
      bytes: data.bytes,
    };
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
