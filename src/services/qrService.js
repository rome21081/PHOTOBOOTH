export class QRService {
  constructor(config = {}) {
    this.libraryUrl = config.libraryUrl ?? "https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js";
    this.size = config.size ?? 280;
    this.loadPromise = null;
  }

  async loadLibrary() {
    if (window.QRCode) return;
    if (this.loadPromise) return this.loadPromise;

    this.loadPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = this.libraryUrl;
      script.async = true;
      script.onload = resolve;
      script.onerror = () => reject(new Error("QRCode.js could not be loaded."));
      document.head.appendChild(script);
    });

    return this.loadPromise;
  }

  async render(container, url) {
    if (!url) throw new Error("QR code URL is missing.");

    await this.loadLibrary();
    container.innerHTML = "";
    container.classList.add("rounded-lg", "bg-white", "p-4");

    new window.QRCode(container, {
      text: url,
      width: this.size,
      height: this.size,
      colorDark: "#020617",
      colorLight: "#FFFFFF",
      correctLevel: window.QRCode.CorrectLevel.H,
    });
  }
}
