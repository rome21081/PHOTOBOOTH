import { APP_STEPS } from "../utils/constants.js";

export class Stepper {
  constructor(container) {
    this.container = container;
  }

  render(activeIndex) {
    this.container.innerHTML = APP_STEPS.map((step, index) => {
      const isActive = index === activeIndex;
      const isComplete = index < activeIndex;
      const itemClass = isActive
        ? "border-slate-950 bg-slate-950 text-white"
        : isComplete
          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
          : "border-slate-200 bg-white text-slate-500";
      const markerClass = isActive ? "bg-white/15 text-white" : "bg-slate-100 text-current";

      return `
        <li>
          <button type="button" data-step-index="${index}" class="flex w-full items-center gap-3 rounded-md border px-3 py-3 text-left text-sm font-semibold transition hover:border-slate-300 hover:bg-white ${itemClass}">
            <span class="grid h-6 w-6 place-items-center rounded-full text-xs ${markerClass}">
              ${isComplete ? "✓" : index + 1}
            </span>
            <span>${step.label}</span>
          </button>
        </li>
      `;
    }).join("");
  }
}
