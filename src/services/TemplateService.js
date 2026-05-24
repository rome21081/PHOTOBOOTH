export class TemplateService {
  constructor(basePath = "./pages") {
    this.basePath = basePath;
    this.cache = new Map();
  }

  async load(name) {
    if (this.cache.has(name)) {
      return this.cache.get(name);
    }

    const response = await fetch(`${this.basePath}/${name}.html`);
    if (!response.ok) {
      throw new Error(`Unable to load page template: ${name}`);
    }

    const template = await response.text();
    this.cache.set(name, template);
    return template;
  }
}
