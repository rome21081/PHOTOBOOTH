import { FILTERS, LAYOUTS, TEXT_COLORS } from "../utils/constants.js";
import { loadImage } from "../utils/dom.js";

export class CompositionService {
  constructor(state) {
    this.state = state;
  }

  async render(canvas) {
    const layout = this.getActiveLayout();
    const context = canvas.getContext("2d");

    canvas.width = layout.width;
    canvas.height = layout.height;
    context.clearRect(0, 0, canvas.width, canvas.height);

    if (this.state.customTemplate) {
      context.fillStyle = "#FFFFFF";
      context.fillRect(0, 0, canvas.width, canvas.height);
      await this.drawPhotos(context, layout, true);
      context.drawImage(this.state.customTemplate, 0, 0, canvas.width, canvas.height);
    } else {
      this.drawFrame(context, layout);
      await this.drawPhotos(context, layout, false);
    }

    this.drawText(context, canvas);
  }

  getActiveLayout() {
    if (this.state.selectedLayout === "custom" && this.state.customTemplate) {
      return {
        width: this.state.customTemplate.width,
        height: this.state.customTemplate.height,
        slots: this.state.photoSlots,
      };
    }

    return LAYOUTS[this.state.selectedLayout];
  }

  drawFrame(context, layout) {
    if (layout.isPolaroid) {
      context.fillStyle = "#FAFAFA";
      context.fillRect(0, 0, layout.width, layout.height);
      context.fillStyle = "#F1F5F9";
      context.fillRect(60, 60, layout.width - 120, layout.width - 120);
      return;
    }

    const gradient = context.createLinearGradient(0, 0, layout.width, layout.height);
    gradient.addColorStop(0, "#FFFFFF");
    gradient.addColorStop(0.52, "#F8FAFC");
    gradient.addColorStop(1, "#FFF7ED");
    context.fillStyle = gradient;
    context.fillRect(0, 0, layout.width, layout.height);

    context.strokeStyle = this.state.templateLineColor;
    context.lineWidth = this.state.templateLineWidth;
    context.strokeRect(
      this.state.templateLineWidth / 2,
      this.state.templateLineWidth / 2,
      layout.width - this.state.templateLineWidth,
      layout.height - this.state.templateLineWidth,
    );
  }

  async drawPhotos(context, layout, skipBorder) {
    const work = this.state.capturedPhotos.map(async (source, index) => {
      if (!source || !layout.slots[index]) return;
      await this.drawPhotoInSlot(context, source, layout.slots[index], skipBorder);
    });

    await Promise.all(work);
  }

  async drawPhotoInSlot(context, source, slot, skipBorder) {
    const image = await loadImage(source);
    const photoCanvas = document.createElement("canvas");
    const photoContext = photoCanvas.getContext("2d", { willReadFrequently: true });

    photoCanvas.width = slot.width;
    photoCanvas.height = slot.height;

    const imageRatio = image.width / image.height;
    const slotRatio = slot.width / slot.height;
    const height = imageRatio > slotRatio ? slot.height : slot.width / imageRatio;
    const width = imageRatio > slotRatio ? slot.height * imageRatio : slot.width;
    const x = (slot.width - width) / 2;
    const y = (slot.height - height) / 2;

    photoContext.drawImage(image, x, y, width, height);
    this.applyFilter(photoContext, photoCanvas);
    context.drawImage(photoCanvas, slot.x, slot.y);

    if (!skipBorder) {
      context.strokeStyle = this.state.templateLineColor;
      context.lineWidth = 4;
      context.strokeRect(slot.x, slot.y, slot.width, slot.height);
    }
  }

  applyFilter(context, canvas) {
    const filter = FILTERS[this.state.currentFilter];
    if (!filter || this.state.currentFilter === "none") return;

    const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
    filter.apply(imageData.data);
    context.putImageData(imageData, 0, 0);
  }

  drawText(context, canvas) {
    if (!this.state.photoText.trim()) return;

    context.save();
    context.font = `700 ${this.state.textSize}px Comfortaa, cursive`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = TEXT_COLORS[this.state.textColor] ?? "#FFFFFF";
    context.shadowColor = "rgba(0, 0, 0, 0.45)";
    context.shadowBlur = 12;
    context.shadowOffsetY = 4;
    context.fillText(this.state.photoText, canvas.width / 2, canvas.height - this.state.textSize - 32);
    context.restore();
  }
}
