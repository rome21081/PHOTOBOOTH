import { LAYOUTS } from "../utils/constants.js";
import { createElement, loadImage, showMessage } from "../utils/dom.js";

export class LayoutSelector {
  constructor(state, { onChange }) {
    this.state = state;
    this.onChange = onChange;
  }

  mount(grid, uploadInput, feedbackContainer) {
    this.grid = grid;
    this.feedbackContainer = feedbackContainer;
    this.render();

    uploadInput.addEventListener("change", (event) => {
      const [file] = event.target.files;
      if (file) this.loadCustomTemplate(file);
    });
  }

  render() {
    this.grid.innerHTML = "";

    Object.entries(LAYOUTS).forEach(([key, layout]) => {
      const button = createElement(
        "button",
        this.cardClasses(key),
        { type: "button", "data-layout": key, "aria-pressed": String(this.state.selectedLayout === key) },
      );

      button.innerHTML = `
        <span class="block rounded-md border border-slate-200 bg-slate-50 p-3">${this.previewMarkup(layout.preview)}</span>
        <span class="mt-3 block text-left text-base font-bold text-slate-950">${layout.name}</span>
        <span class="mt-1 block text-left text-sm text-slate-600">${layout.description}</span>
      `;
      button.addEventListener("click", () => this.select(key));
      this.grid.appendChild(button);
    });
  }

  select(layoutKey) {
    const layout = LAYOUTS[layoutKey];

    this.state.selectedLayout = layoutKey;
    this.state.photoSlots = layout.slots;
    this.state.maxPhotos = layout.photoCount;
    this.state.capturedPhotos = Array(layout.photoCount).fill(null);
    this.state.currentPhotoIndex = 0;
    this.state.customTemplate = null;

    this.render();
    this.feedbackContainer.innerHTML = "";
    this.onChange(layout);
  }

  async loadCustomTemplate(file) {
    if (file.type !== "image/png") {
      showMessage(this.feedbackContainer, "error", "Unsupported file", "Please upload a PNG template.");
      return;
    }

    const source = await fileToDataUrl(file);
    const image = await loadImage(source);
    const margin = image.width * 0.1;
    const slotWidth = image.width - margin * 2;
    const slotHeight = (image.height - margin * 5) / 4;

    this.state.selectedLayout = "custom";
    this.state.customTemplate = image;
    this.state.maxPhotos = 4;
    this.state.capturedPhotos = Array(4).fill(null);
    this.state.currentPhotoIndex = 0;
    this.state.photoSlots = Array.from({ length: 4 }, (_, index) => ({
      x: margin,
      y: margin * (index + 1) + slotHeight * index,
      width: slotWidth,
      height: slotHeight,
    }));

    this.render();
    this.feedbackContainer.innerHTML = `
      <div class="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
        <strong class="block font-semibold">Custom template loaded</strong>
        <p class="mt-1">${image.width}x${image.height}px template with four generated photo slots.</p>
        <img src="${source}" alt="Custom template preview" class="mt-3 max-h-64 rounded-md border border-emerald-100 bg-white object-contain" />
      </div>
    `;
    this.onChange();
  }

  cardClasses(layoutKey) {
    const active = this.state.selectedLayout === layoutKey;
    return [
      "rounded-lg border bg-white p-4 text-left transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-panel focus:outline-none focus:ring-4 focus:ring-slate-200",
      active ? "border-slate-950 ring-2 ring-slate-200" : "border-slate-200",
    ].join(" ");
  }

  previewMarkup(type) {
    const baseSlot = '<span class="rounded bg-brand-sky/70"></span>';

    if (type === "polaroid") {
      return '<span class="block aspect-[4/5] bg-white p-3 shadow-sm"><span class="block h-3/4 rounded bg-brand-rose/70"></span></span>';
    }

    if (type === "grid") {
      return `<span class="grid aspect-square grid-cols-2 gap-1">${baseSlot.repeat(4)}</span>`;
    }

    if (type === "sidebar") {
      return `<span class="grid aspect-[5/4] grid-cols-[2fr_1fr] grid-rows-3 gap-1"><span class="row-span-3 rounded bg-brand-rose/70"></span>${baseSlot.repeat(3)}</span>`;
    }

    return `<span class="grid aspect-[3/5] grid-rows-4 gap-1">${baseSlot.repeat(4)}</span>`;
  }
}

const fileToDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => resolve(event.target.result);
    reader.onerror = () => reject(new Error("Could not read the selected file."));
    reader.readAsDataURL(file);
  });
