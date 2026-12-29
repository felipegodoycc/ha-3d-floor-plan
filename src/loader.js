// The only file Home Assistant loads on every page. The card itself (three.js, ~600 KB) comes when one is shown.
import { cardSize, checkConfig, loadHome, spanish } from './api.js';
import { schema } from './logic.js';

const FILL = 'display:block;height:100%';

class FloorPlan3dCard extends HTMLElement {
  static async getConfigForm() {
    const { hass } = document.querySelector('home-assistant');
    return schema(await loadHome(hass), spanish(hass));
  }

  static getStubConfig() {
    return { entities: {} };
  }

  constructor() {
    super();
    this.wait = 3000;
  }

  setConfig(config) {
    checkConfig(config); // here, so Home Assistant shows the error of a bad configuration at once
    this.config = config;
    if (this.view) this.view.setConfig(config);
  }

  set hass(hass) {
    this._hass = hass;
    if (this.view) this.view.hass = hass;
  }

  getCardSize() {
    return cardSize(this.config);
  }

  getGridOptions() {
    return { columns: 12, rows: 8, min_columns: 6, min_rows: 4 };
  }

  connectedCallback() {
    this.style.cssText = FILL; // not in the constructor: createElement refuses a new element that has attributes
    this.load();
  }

  disconnectedCallback() {
    clearTimeout(this.retry);
  }

  async load() {
    if (this.view || this.loading) return;
    this.loading = true;
    try {
      await import('./view.js');
    } catch (e) {
      console.error('floor-plan-3d-card', e);
      this.loading = false;
      if (!this.isConnected) return; // connecting again tries again
      this.textContent = spanish(this._hass) ? 'No se pudo cargar la tarjeta.' : 'The card could not be loaded.';
      this.retry = setTimeout(() => this.load(), this.wait);
      this.wait = Math.min(this.wait * 2, 60000);
      return;
    }
    this.loading = false;
    this.view = document.createElement('floor-plan-3d-view');
    this.view.style.cssText = FILL;
    this.view.setConfig(this.config ?? { entities: {} });
    if (this._hass) this.view.hass = this._hass;
    this.replaceChildren(this.view);
  }
}

if (!customElements.get('floor-plan-3d-card')) {
  customElements.define('floor-plan-3d-card', FloorPlan3dCard);
  (window.customCards ??= []).push({ type: 'floor-plan-3d-card', name: '3D Floor Plan', description: spanish() ? 'Tu casa en 3D, con sus luces y equipos' : 'Your home in 3D, with its lights and devices', preview: false, documentationURL: 'https://github.com/felipegodoycc/ha-3d-floor-plan' });
}
