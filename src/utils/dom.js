export const $ = (selector, root = document) => root.querySelector(selector);

export const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

export const setHtml = (element, html) => {
  element.innerHTML = html;
  return element;
};

export const showMessage = (container, type, title, body = "") => {
  const variants = {
    info: "border-sky-200 bg-sky-50 text-sky-900",
    success: "border-emerald-200 bg-emerald-50 text-emerald-900",
    error: "border-rose-200 bg-rose-50 text-rose-900",
  };

  container.innerHTML = `
    <div class="rounded-lg border p-4 text-sm ${variants[type] ?? variants.info}">
      <strong class="block font-semibold">${title}</strong>
      ${body ? `<p class="mt-1">${body}</p>` : ""}
    </div>
  `;
};

export const createElement = (tag, className = "", attributes = {}) => {
  const element = document.createElement(tag);
  if (className) element.className = className;

  Object.entries(attributes).forEach(([key, value]) => {
    if (value === undefined || value === null) return;
    element.setAttribute(key, value);
  });

  return element;
};

export const loadImage = (source) =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Unable to load image."));
    image.src = source;
  });

export const sleep = (milliseconds) =>
  new Promise((resolve) => {
    window.setTimeout(resolve, milliseconds);
  });
