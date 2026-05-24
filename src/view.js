const params = new URLSearchParams(window.location.search);
const imageUrl = params.get("image");
const title = params.get("title") || "Photobooth Memory";
const subtitle = params.get("subtitle") || "Thanks for celebrating with us.";
const theme = params.get("theme") || "light";

const pageShell = document.querySelector("#pageShell");
const image = document.querySelector("#memoryImage");
const titleElement = document.querySelector("#memoryTitle");
const subtitleElement = document.querySelector("#memorySubtitle");
const downloadLink = document.querySelector("#downloadLink");
const openImageLink = document.querySelector("#openImageLink");

applyTheme(theme);
titleElement.textContent = title;
subtitleElement.textContent = subtitle;

if (imageUrl && isSafeCloudinaryUrl(imageUrl)) {
  image.src = imageUrl;
  downloadLink.href = imageUrl;
  openImageLink.href = imageUrl;
} else {
  image.replaceWith(createErrorState());
  downloadLink.classList.add("hidden");
  openImageLink.classList.add("hidden");
}

function applyTheme(selectedTheme) {
  const themes = {
    light: "min-h-screen bg-white/82 px-4 py-6 backdrop-blur-sm",
    dark: "min-h-screen bg-slate-950/78 px-4 py-6 backdrop-blur-sm",
    event: "min-h-screen bg-rose-950/55 px-4 py-6 backdrop-blur-sm",
  };

  pageShell.className = themes[selectedTheme] || themes.light;
}

function isSafeCloudinaryUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname.endsWith("cloudinary.com");
  } catch {
    return false;
  }
}

function createErrorState() {
  const element = document.createElement("div");
  element.className = "rounded-md border border-rose-200 bg-rose-50 p-6 text-center text-rose-950";
  element.innerHTML = `
    <strong class="block text-lg font-bold">Preview unavailable</strong>
    <p class="mt-2 text-sm">The QR link is missing a valid Cloudinary image URL.</p>
  `;
  return element;
}
