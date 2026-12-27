// The dashboard card: loads the home, follows the entities and answers the touches.
import { Scene } from './scene.js';
import { RANK, daylight, fitting, isActive, lightOn, readHome, schema, tapAction } from './logic.js';

const API = '/api/floor_plan_3d/';
const HOLD = 500, MOVE = 8; // milliseconds and pixels
const STYLE = `
:host{display:block;height:100%}
ha-card{height:100%;display:flex;flex-direction:column;overflow:hidden}
h2{margin:0;padding:16px 16px 0;font:var(--ha-font-weight-normal,400) var(--ha-font-size-2xl,24px)/1.3 var(--ha-font-family-heading,inherit);color:var(--ha-card-header-color,var(--primary-text-color))}
.view{position:relative;flex:1;min-height:200px;overflow:hidden}
canvas{position:absolute;inset:0;width:100%;height:100%;cursor:grab;outline-offset:-3px}
canvas:active{cursor:grabbing}
.points{position:absolute;inset:0;pointer-events:none;overflow:hidden}
.point{position:absolute;left:0;top:0;pointer-events:auto;touch-action:pan-y;min-width:44px;min-height:44px;padding:0;border:0;background:none;color:inherit;font:inherit;display:grid;place-items:center;cursor:pointer;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
.point>span{display:flex;align-items:center;gap:4px;padding:4px;border-radius:16px;background:color-mix(in srgb,var(--card-background-color,#fff) 82%,transparent);color:var(--secondary-text-color);font-size:12px;line-height:18px;white-space:nowrap;box-shadow:0 1px 4px #0004}
.point>span:has(b),.point>span:has(i){padding-inline:6px 9px}
.point b{font-weight:500;color:var(--primary-text-color)}
.point i{font-style:normal}
.point.on>span{color:var(--state-active-color,#c77800)}
.point.off>span{opacity:.6}
.point.hidden:not(:focus-visible){opacity:0;pointer-events:none}
.point:focus-visible{z-index:1}
.point:focus-visible>span{outline:2px solid var(--primary-color);outline-offset:2px}
.point ha-state-icon{--mdc-icon-size:18px;display:flex}
.reset{position:absolute;right:8px;top:8px;min-width:44px;min-height:44px;border:0;border-radius:22px;background:color-mix(in srgb,var(--card-background-color,#fff) 82%,transparent);color:var(--primary-text-color);cursor:pointer}
.reset[hidden]{display:none}
.message{position:absolute;inset:0;display:grid;place-items:center;padding:24px;text-align:center;color:var(--secondary-text-color);pointer-events:none}
.message:empty{display:none}`;

const spanish = hass => (hass?.locale?.language ?? hass?.language ?? navigator.language).startsWith('es');
const loadHome = async hass => {
  const r = await hass.fetchWithAuth(API + 'home.json');
  if (!r.ok) throw new Error(`home.json: ${r.status}`);
  return readHome(await r.json());
};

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
    this.attachShadow({ mode: 'open' }).innerHTML = `<style>${STYLE}</style><ha-card><h2 hidden></h2><div class="view"><canvas tabindex="0" role="img"></canvas><div class="points"></div><button class="reset" hidden></button><div class="message" role="status"></div></div></ha-card>`;
    const $ = s => this.shadowRoot.querySelector(s);
    this.$ = { title: $('h2'), view: $('.view'), points: $('.points'), reset: $('.reset'), message: $('.message') };
    this.$.reset.append(Object.assign(document.createElement('ha-icon'), { icon: 'mdi:rotate-3d-variant' }));
    this.$.reset.onclick = () => { this.scene?.reset(); this.$.reset.hidden = true; };
    this.sizes = new ResizeObserver(() => this.resize());
  }

  setConfig(config) {
    if (config.entities !== undefined && (typeof config.entities !== 'object' || Array.isArray(config.entities) || !config.entities)) throw new Error('"entities" must be a map of points and entities');
    this.config = config;
    this.$.title.textContent = config.title ?? '';
    this.$.title.hidden = !config.title;
    // In a section the grid decides the height; elsewhere, this one.
    this.$.view.style.flexBasis = `${Number(config.height) || 420}px`;
    if (this.home) this.makePoints();
  }

  set hass(hass) {
    const first = !this._hass, old = this._hass;
    this._hass = hass;
    if (first) this.start();
    else if (this.scene && this.watched?.some(id => old.states[id] !== hass.states[id])) this.update();
  }

  getCardSize() {
    return Math.ceil(((Number(this.config?.height) || 420) + (this.config?.title ? 48 : 0)) / 50);
  }

  getGridOptions() {
    return { columns: 12, rows: 8, min_columns: 6, min_rows: 4 };
  }

  connectedCallback() {
    this.sizes.observe(this.$.view);
    this.start();
  }

  disconnectedCallback() {
    this.sizes.disconnect();
    this.scene?.dispose();
    this.scene = null;
    this.turn = null; // a load in progress is no longer wanted
    this.home = this.points = this.watched = null;
    this.$.points.replaceChildren();
  }

  say(en, es) {
    this.$.message.textContent = spanish(this._hass) ? es : en;
  }

  async start() {
    if (!this._hass || !this.isConnected || this.turn) return;
    const turn = (this.turn = {});
    this.say('Loading…', 'Cargando…');
    try {
      const home = await loadHome(this._hass);
      if (this.turn !== turn) return;
      this.home = home;
      // A new canvas each time: a lost WebGL context cannot be used again.
      const old = this.$.view.querySelector('canvas'), canvas = old.cloneNode();
      old.replaceWith(canvas);
      canvas.setAttribute('aria-label', spanish(this._hass) ? 'Casa en 3D. Las flechas la giran.' : 'Home in 3D. The arrow keys turn it.');
      try {
        this.scene = new Scene(canvas, home, () => this.place());
      } catch {
        return this.say('This browser cannot show 3D (WebGL).', 'Este navegador no puede mostrar 3D (WebGL).');
      }
      const scene = this.scene;
      scene.controls.addEventListener('start', () => { this.$.reset.hidden = false; });
      canvas.addEventListener('webglcontextlost', e => {
        e.preventDefault();
        if (this.scene === scene) { this.disconnectedCallback(); this.connectedCallback(); }
      });
      canvas.addEventListener('keydown', e => this.key(e));
      this.touch(canvas, e => this.pointAt(e));
      this.$.reset.title = spanish(this._hass) ? 'Volver a la vista inicial' : 'Back to the first view';
      this.$.reset.setAttribute('aria-label', this.$.reset.title);
      this.resize();
      this.makePoints();
      if (home.clean) {
        const r = await this._hass.fetchWithAuth(API + 'model.glb');
        if (!r.ok) throw new Error(`model.glb: ${r.status}`);
        const data = await r.arrayBuffer();
        if (this.turn !== turn) return;
        await scene.addModel(data);
        if (this.turn !== turn) return;
        this.update();
      }
      this.$.message.textContent = '';
    } catch (e) {
      if (this.turn !== turn) return;
      console.error('floor-plan-3d-card', e);
      this.say(`The home could not be loaded (${e.message}).`, `No se pudo cargar la casa (${e.message}).`);
    }
  }

  resize() {
    this.scene?.resize(this.$.view.clientWidth, this.$.view.clientHeight);
  }

  // One button for each point with an entity.
  makePoints() {
    const entities = this.config.entities ?? {};
    this.points = [...this.home.lights.map(point => ({ point, isLight: true })), ...this.home.devices.map(point => ({ point, isLight: false }))]
      .filter(p => typeof entities[p.point.id] === 'string' && entities[p.point.id])
      .map(p => {
        const button = document.createElement('button'), chip = document.createElement('span'), icon = document.createElement('ha-state-icon');
        button.type = 'button';
        chip.append(icon);
        button.append(chip);
        const entry = { ...p, entity: entities[p.point.id], button, chip, icon };
        this.touch(button, () => entry);
        button.onclick = e => { if (e.detail === 0) this.act(entry, 'tap'); }; // keyboard; the touches are handled in touch()
        return entry;
      });
    this.watched = [...this.points.map(p => p.entity), 'sun.sun'];
    this.$.points.replaceChildren(...this.points.map(p => p.button));
    this.update();
  }

  update() {
    if (!this.scene || !this.points) return;
    const { states } = this._hass, active = new Set(), lights = [];
    let sensor;
    for (const p of this.points) {
      const state = states[p.entity], on = p.isLight ? lightOn(state, p.point) : null, works = p.isLight ? state?.state === 'on' : isActive(state);
      if (on) lights.push({ point: p.point, ...on });
      if (!p.isLight && works) active.add(p.point.id);
      if (p.point.daylight) sensor = state;
      const missing = !state || state.state === 'unavailable', value = state ? this._hass.formatEntityState?.(state) ?? state.state : spanish(this._hass) ? 'No existe' : 'Not found';
      p.icon.hass = this._hass;
      p.icon.stateObj = state;
      p.button.className = `point${works ? ' on' : ''}${missing ? ' off' : ''}`;
      p.rank = missing ? RANK.quiet : works ? RANK.on : p.isLight ? RANK.light : p.entity.startsWith('sensor.') ? RANK.value : RANK.quiet;
      p.button.title = `${p.point.name}: ${value}`;
      p.button.setAttribute('aria-label', p.button.title);
      if (p.isLight) p.button.setAttribute('aria-pressed', String(works));
      const texts = [];
      if (this.config.names) texts.push(Object.assign(document.createElement('i'), { textContent: p.point.name }));
      if (!p.isLight && !missing && p.entity.startsWith('sensor.')) texts.push(Object.assign(document.createElement('b'), { textContent: value }));
      p.chip.replaceChildren(p.icon, ...texts);
    }
    this.scene.light(daylight(states['sun.sun'], sensor), lights, active);
  }

  place() {
    const spots = (this.points ?? []).map(({ point, rank, chip }) => {
      const end = point.end ?? point.at, at = point.at.map((v, i) => (v + end[i]) / 2);
      if (point.figure) at[2] += 1.5;
      const [x, y] = this.scene.project(at);
      return { x, y, rank, width: chip.offsetWidth, height: chip.offsetHeight };
    });
    fitting(spots).forEach((fits, i) => {
      const { button } = this.points[i], { x, y } = spots[i];
      button.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
      button.classList.toggle('hidden', !fits);
    });
  }

  // The device or lamp drawn under the finger.
  pointAt(e) {
    const box = this.$.view.getBoundingClientRect(), hit = this.scene?.pick(e.clientX - box.left, e.clientY - box.top);
    return hit && this.points?.find(({ point }) => point.id === hit.point || (hit.part && (point.item ?? point.id) === hit.part));
  }

  // Tap or hold. A drag turns the home and does nothing else.
  touch(element, find) {
    let press = null;
    const end = () => { clearTimeout(press?.timer); press = null; };
    element.addEventListener('pointerdown', e => {
      if (press || !e.isPrimary) return end(); // a second finger is a pinch
      if (e.button) return;
      const point = find(e);
      if (point) press = { point, x: e.clientX, y: e.clientY, id: e.pointerId, timer: setTimeout(() => { end(); this.act(point, 'hold'); }, HOLD) };
    });
    element.addEventListener('pointermove', e => { if (press?.id === e.pointerId && Math.hypot(e.clientX - press.x, e.clientY - press.y) > MOVE) end(); });
    element.addEventListener('pointerup', e => { if (press?.id !== e.pointerId) return; const { point } = press; end(); this.act(point, 'tap'); });
    for (const n of ['pointercancel', 'pointerleave']) element.addEventListener(n, end);
    element.addEventListener('contextmenu', e => {
      e.preventDefault();
      if (e.pointerType === 'touch') return; // the long press already did it
      const point = find(e);
      if (point) this.act(point, 'hold');
    });
  }

  act({ entity, isLight }, how) {
    const state = this._hass.states[entity];
    if (how === 'tap' && state && state.state !== 'unavailable' && tapAction(isLight, entity) === 'toggle') this._hass.callService('homeassistant', 'toggle', { entity_id: entity });
    else this.dispatchEvent(new CustomEvent('hass-more-info', { bubbles: true, composed: true, detail: { entityId: entity } }));
  }

  key(e) {
    const step = { ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }[e.key];
    if (!step) return;
    e.preventDefault();
    this.scene.turn(...step);
    this.$.reset.hidden = false;
  }
}

if (!customElements.get('floor-plan-3d-card')) {
  customElements.define('floor-plan-3d-card', FloorPlan3dCard);
  (window.customCards ??= []).push({ type: 'floor-plan-3d-card', name: '3D Floor Plan', description: spanish() ? 'Tu casa en 3D, con sus luces y equipos' : 'Your home in 3D, with its lights and devices', preview: false, documentationURL: 'https://github.com/felipegodoycc/ha-3d-floor-plan' });
}
