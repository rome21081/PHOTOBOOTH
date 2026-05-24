const SAFE_PADDING = 60;
const SLOT_GAP = 40;

export const APP_STEPS = [
  { id: "camera", label: "Camera" },
  { id: "layout", label: "Layout" },
  { id: "capture", label: "Capture" },
  { id: "compose", label: "Edit" },
  { id: "export", label: "Export" },
];

export const LAYOUTS = {
  polaroid: {
    name: "Polaroid",
    description: "Single photo",
    width: 800,
    height: 1000,
    photoCount: 1,
    slots: [{ x: 80, y: 80, width: 640, height: 640 }],
    preview: "polaroid",
    isPolaroid: true,
  },
  filmstrip: {
    name: "Film Strip",
    description: "Four stacked shots",
    width: 600,
    height: 1800,
    photoCount: 4,
    preview: "filmstrip",
    slots: [
      { x: 50, y: 50, width: 500, height: 375 },
      { x: 50, y: 475, width: 500, height: 375 },
      { x: 50, y: 900, width: 500, height: 375 },
      { x: 50, y: 1325, width: 500, height: 375 },
    ],
  },
  grid2x2: {
    name: "2x2 Grid",
    description: "Balanced square grid",
    width: 1200,
    height: 1200,
    photoCount: 4,
    preview: "grid",
    slots: (() => {
      const usable = 1200 - SAFE_PADDING * 2;
      const size = (usable - SLOT_GAP) / 2;

      return [
        { x: SAFE_PADDING, y: SAFE_PADDING, width: size, height: size },
        { x: SAFE_PADDING + size + SLOT_GAP, y: SAFE_PADDING, width: size, height: size },
        { x: SAFE_PADDING, y: SAFE_PADDING + size + SLOT_GAP, width: size, height: size },
        {
          x: SAFE_PADDING + size + SLOT_GAP,
          y: SAFE_PADDING + size + SLOT_GAP,
          width: size,
          height: size,
        },
      ];
    })(),
  },
  vertical: {
    name: "Vertical Strip",
    description: "Tall keepsake strip",
    width: 800,
    height: 2400,
    photoCount: 4,
    preview: "filmstrip",
    slots: [
      { x: 100, y: 50, width: 600, height: 550 },
      { x: 100, y: 650, width: 600, height: 550 },
      { x: 100, y: 1250, width: 600, height: 550 },
      { x: 100, y: 1850, width: 600, height: 550 },
    ],
  },
  sidebar: {
    name: "Main + Side",
    description: "Hero image with details",
    width: 1400,
    height: 1200,
    photoCount: 4,
    preview: "sidebar",
    slots: (() => {
      const mainWidth = 780;
      const sideWidth = 420;
      const mainHeight = 1200 - SAFE_PADDING * 2;
      const sideHeight = (mainHeight - SLOT_GAP * 2) / 3;

      return [
        { x: SAFE_PADDING, y: SAFE_PADDING, width: mainWidth, height: mainHeight },
        { x: SAFE_PADDING + mainWidth + SLOT_GAP, y: SAFE_PADDING, width: sideWidth, height: sideHeight },
        {
          x: SAFE_PADDING + mainWidth + SLOT_GAP,
          y: SAFE_PADDING + sideHeight + SLOT_GAP,
          width: sideWidth,
          height: sideHeight,
        },
        {
          x: SAFE_PADDING + mainWidth + SLOT_GAP,
          y: SAFE_PADDING + (sideHeight + SLOT_GAP) * 2,
          width: sideWidth,
          height: sideHeight,
        },
      ];
    })(),
  },
};

export const FILTERS = {
  none: { label: "None", apply: () => {} },
  grayscale: {
    label: "B&W",
    apply: (data) => {
      for (let i = 0; i < data.length; i += 4) {
        const gray = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
        data[i] = gray;
        data[i + 1] = gray;
        data[i + 2] = gray;
      }
    },
  },
  sepia: {
    label: "Sepia",
    apply: (data) => {
      for (let i = 0; i < data.length; i += 4) {
        const red = data[i];
        const green = data[i + 1];
        const blue = data[i + 2];
        data[i] = Math.min(255, red * 0.393 + green * 0.769 + blue * 0.189);
        data[i + 1] = Math.min(255, red * 0.349 + green * 0.686 + blue * 0.168);
        data[i + 2] = Math.min(255, red * 0.272 + green * 0.534 + blue * 0.131);
      }
    },
  },
  vintage: {
    label: "Vintage",
    apply: (data) => {
      for (let i = 0; i < data.length; i += 4) {
        data[i] = Math.min(255, data[i] * 1.18 + 24);
        data[i + 1] = Math.min(255, data[i + 1] * 1.08 + 14);
        data[i + 2] = Math.min(255, data[i + 2] * 0.88);
      }
    },
  },
  warm: {
    label: "Warm",
    apply: (data) => {
      for (let i = 0; i < data.length; i += 4) {
        data[i] = Math.min(255, data[i] + 28);
        data[i + 1] = Math.min(255, data[i + 1] + 12);
      }
    },
  },
  cool: {
    label: "Cool",
    apply: (data) => {
      for (let i = 0; i < data.length; i += 4) {
        data[i + 1] = Math.min(255, data[i + 1] + 12);
        data[i + 2] = Math.min(255, data[i + 2] + 30);
      }
    },
  },
  bright: {
    label: "Bright",
    apply: (data) => {
      for (let i = 0; i < data.length; i += 4) {
        data[i] = Math.min(255, data[i] * 1.25);
        data[i + 1] = Math.min(255, data[i + 1] * 1.25);
        data[i + 2] = Math.min(255, data[i + 2] * 1.25);
      }
    },
  },
};

export const TEXT_COLORS = {
  white: "#FFFFFF",
  black: "#000000",
  rose: "#E11D48",
  sky: "#0284C7",
};

export const FRAME_COLORS = ["#E11D48", "#7F1D1D", "#0284C7", "#F59E0B", "#FFFFFF", "#111827"];
