// The home in 3D. Draws only when something changes. x and y are those of the plan seen from above; in three.js the height is Y.
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MAX_LIGHTS, MAX_RECTS, isInFront, rects } from './logic.js';

// A model brings everything inside: it must not make each viewer ask another server for something.
const inside = new T.LoadingManager().setURLModifier(url => (/^(blob|data):/.test(url) ? url : 'data:,'));
const free = root => root.traverse(o => {
  o.geometry?.dispose();
  for (const m of [o.material ?? []].flat()) { (m.uniforms?.map.value ?? m.map)?.dispose(); m.dispose(); }
});
const v3 = ([x, y, z]) => new T.Vector3(x, z, y);
const VERTEX = 'varying vec3 w,n;varying vec2 u;void main(){u=uv;n=(vec4(normalMatrix*normal,0.)*viewMatrix).xyz;w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}';
// Each lamp lights only its rooms, so the light does not go through the walls.
const FRAGMENT = `uniform vec3 base,col,own;uniform vec4 rect[${MAX_RECTS}],la[${MAX_LIGHTS}],lb[${MAX_LIGHTS}];uniform vec3 lcol[${MAX_LIGHTS}];uniform float room[${MAX_RECTS}],dark,cut,opacity,hasMap;uniform int nRect,nLight;uniform sampler2D map;uniform mat3 rep;varying vec3 w,n;varying vec2 u;
float roomAt(vec3 p){for(int i=0;i<nRect;i++){vec4 r=rect[i];if(p.x>=r.x&&p.x<=r.z&&p.z>=r.y&&p.z<=r.w)return room[i];}return -1.;}
bool has(float mask,float r){return mod(floor(mask/exp2(r)),2.)>.5;}
void main(){
 #ifdef CUT
 if(w.y>cut)discard;
 #endif
 vec3 N=normalize(n);if(!gl_FrontFacing)N=-N;
 vec4 c=vec4(col,opacity);if(hasMap>.5)c*=texture2D(map,(rep*vec3(u,1.)).xy);
 float s=.66+.34*max(dot(N,normalize(vec3(.35,.85,.55))),0.),r=roomAt(w+N*.12);if(r<0.)r=roomAt(w);
 vec3 l=base,rest;if(r>=0.&&has(dark,r))l=min(l,vec3(.06,.07,.1));
 rest=1.-min(c.rgb*s*l,1.);
 if(r>=0.)for(int i=0;i<nLight;i++){
  if(!has(lb[i].w,r))continue;
  vec3 d=lb[i].xyz-la[i].xyz,q=la[i].xyz+d*clamp(dot(w-la[i].xyz,d)/max(dot(d,d),1e-6),0.,1.),h=q-w;float a=length(h),far=length(h.xz)/la[i].w;
  float face=.35+.65*max(dot(N,h/max(a,.001)),0.),up=1.-.8*smoothstep(0.,.15,w.y-q.y);
  rest*=1.-min(c.rgb*s*lcol[i]*1.2*face*up*exp(-far*far)/(1.+.1*a*a),1.); // lights blend instead of burning the image
 }
 rest*=1.-min(own*s*(.3+.7*c.rgb),1.);
 gl_FragColor=vec4(1.-rest,c.a);
 #include <colorspace_fragment>
}`;

export class Scene {
  constructor(canvas, home, changed) {
    this.home = home;
    this.changed = changed;
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    this.scene = new T.Scene();
    this.parts = new Map();
    this.shared = {
      base: { value: new T.Vector3(1, 1, 1) }, rect: { value: Array.from({ length: MAX_RECTS }, () => new T.Vector4()) }, room: { value: new Float32Array(MAX_RECTS) }, nRect: { value: 0 },
      dark: { value: home.rooms.reduce((m, r, i) => m + (r.dark ? 2 ** i : 0), 0) }, cut: { value: home.cut + 0.001 },
      la: { value: Array.from({ length: MAX_LIGHTS }, () => new T.Vector4()) }, lb: { value: Array.from({ length: MAX_LIGHTS }, () => new T.Vector4()) }, lcol: { value: Array.from({ length: MAX_LIGHTS }, () => new T.Vector3()) }, nLight: { value: 0 },
    };
    this.build();
    this.camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, { enablePan: false, zoomToCursor: true, minZoom: 0.7, maxZoom: 6, minPolarAngle: 0.15, maxPolarAngle: 1.35 });
    this.controls.touches = { ONE: T.TOUCH.ROTATE, TWO: T.TOUCH.DOLLY_ROTATE };
    canvas.style.touchAction = 'pan-y'; // one finger up or down still scrolls the dashboard
    this.controls.addEventListener('change', () => this.draw());
    this.reset();
  }

  mask(ids) {
    return this.home.rooms.reduce((m, r, i) => m + (ids.includes(r.id) ? 2 ** i : 0), 0);
  }

  material(color, { map = null, opacity = 1, own = { value: new T.Color(0) }, transparent = opacity < 1, cut = false } = {}) {
    return new T.ShaderMaterial({
      defines: cut ? { CUT: 1 } : {}, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: T.DoubleSide, transparent, depthWrite: !transparent,
      uniforms: { ...this.shared, col: { value: new T.Color(color) }, own, opacity: { value: opacity }, map: { value: map }, hasMap: { value: map ? 1 : 0 }, rep: { value: map?.matrix ?? new T.Matrix3() } },
    });
  }

  add(geometry, x, y, z, color, part, cut) {
    const mesh = new T.Mesh(geometry, this.material(color, { cut }));
    mesh.position.set(x, y, z);
    this.scene.add(mesh);
    if (part) this.name(part, mesh);
    return mesh;
  }

  name(part, mesh) {
    mesh.userData.part = part;
    this.parts.set(part, [...(this.parts.get(part) ?? []), mesh]);
  }

  build() {
    const { home, shared } = this, all = home.rooms.flatMap((r, i) => rects(r).map(a => [a, i]));
    shared.nRect.value = all.length;
    all.forEach(([[x, y, w, d], i], k) => {
      shared.rect.value[k].set(x, y, x + w, y + d);
      shared.room.value[k] = i;
      this.add(new T.BoxGeometry(w, 0.12, d), x + w / 2, -0.06, y + d / 2, home.rooms[i].floor);
    });
    this.walls = home.walls.map(wall => {
      const [x, y] = wall.from, [X, Y] = wall.to, l = Math.hypot(X - x, Y - y), g = wall.thickness ?? 0.1;
      const mesh = this.add(new T.BoxGeometry(l + g, 1, g).translate(0, 0.5, 0), (x + X) / 2, -0.12, (y + Y) / 2, wall.color);
      mesh.rotation.y = -Math.atan2(Y - y, X - x);
      return { wall, mesh, height: Math.min(wall.height ?? home.cut, home.cut) };
    });
    for (const f of home.furniture) {
      const [x, y, w, d] = f.area, h = f.height, r = Math.min(f.round ?? 0, w / 2, d / 2, h / 2) * 0.99;
      const geometry = f.shape === 'cylinder' ? new T.CylinderGeometry(0.5, 0.5, h, 40).scale(w, 1, d) : r > 0 ? new RoundedBoxGeometry(w, h, d, 4, r) : new T.BoxGeometry(w, h, d);
      this.add(geometry, x + w / 2, (f.base ?? 0) + h / 2, y + d / 2, f.color, f.id, (f.base ?? 0) + h > home.cut);
    }
    this.figures = new Map(home.devices.filter(q => q.figure).map(q => {
      const p = v3(q.at), group = new T.Group(), color = new T.Color(q.glow);
      for (const [g, y] of [[new T.CapsuleGeometry(0.15, 0.62, 8, 24), 0.62], [new T.SphereGeometry(0.135, 24, 16), 1.27], [new T.RingGeometry(0.27, 0.31, 48).rotateX(-Math.PI / 2), 0.02]]) {
        const mesh = new T.Mesh(g, new T.MeshBasicMaterial({ color, side: T.DoubleSide }));
        mesh.position.set(p.x, p.y + y, p.z);
        mesh.userData.point = q.id;
        group.add(mesh);
      }
      group.visible = false;
      this.scene.add(group);
      return [q.id, group];
    }));
    const xs = shared.rect.value.slice(0, all.length);
    this.box = [Math.min(...xs.map(r => r.x)), Math.min(...xs.map(r => r.y)), Math.max(...xs.map(r => r.z)), Math.max(...xs.map(r => r.w))];
  }

  async addModel(data) {
    const { scene } = await new GLTFLoader(inside).parseAsync(data, '');
    if (this.gone) return free(scene);
    const paint = ({ color, map, opacity, transparent }, cut) => this.material(color ?? '#ffffff', { map, opacity, transparent, cut });
    scene.updateMatrixWorld(true);
    scene.traverse(o => {
      if (!o.isMesh) return;
      // Discarding pixels is slow on phones: only for what is taller than the cut.
      const cut = new T.Box3().setFromObject(o).max.y > this.home.cut;
      o.material = Array.isArray(o.material) ? o.material.map(m => paint(m, cut)) : paint(o.material, cut);
      if (typeof o.userData.part === 'string') this.name(o.userData.part, o);
    });
    this.scene.add(scene);
    this.draw();
  }

  // The view the person chose for the home.
  reset() {
    const { turn, tilt, zoom } = this.home.view, a = T.MathUtils.degToRad(turn), h = T.MathUtils.degToRad(Math.min(80, Math.max(13, tilt))), [x, z, X, Z] = this.box;
    this.controls.target.set((x + X) / 2, this.home.cut / 3, (z + Z) / 2);
    this.camera.position.set(Math.cos(h) * Math.sin(a), Math.sin(h), Math.cos(h) * Math.cos(a)).multiplyScalar(100).add(this.controls.target);
    this.camera.zoom = zoom;
    this.camera.updateProjectionMatrix();
    this.controls.update();
    this.draw();
  }

  // Turn it without a pointer.
  turn(side, up) {
    const from = this.camera.position.clone().sub(this.controls.target), s = new T.Spherical().setFromVector3(from);
    s.theta += side;
    s.phi = Math.min(this.controls.maxPolarAngle, Math.max(this.controls.minPolarAngle, s.phi + up));
    this.camera.position.setFromSpherical(s).add(this.controls.target);
    this.controls.update();
  }

  resize(width, height) {
    if (!width || !height) return;
    this.size = [width, height];
    this.renderer.setSize(width, height, false);
    // The home fits from any side, so it does not change size while it turns.
    const [x, z, X, Z] = this.box, across = Math.hypot(X - x, Z - z) * 1.04, up = across * 0.86 + this.home.cut * 0.9, k = Math.max(across / width, up / height) / 2;
    Object.assign(this.camera, { left: -k * width, right: k * width, top: k * height, bottom: -k * height });
    this.camera.updateProjectionMatrix();
    this.draw();
  }

  // lights: [{point, color, strength}]; active: ids of the devices that are working.
  light(day, lights, active) {
    const s = this.shared, glow = this.home.devices.filter(q => q.glow && active.has(q.id));
    const night = [0.075, 0.095, 0.18], noon = [0.8, 0.82, 0.87];
    s.base.value.set(...noon.map((v, i) => night[i] + (v - night[i]) * day));
    const all = [
      ...lights.map(({ point, color, strength }) => ({ a: point.at, b: point.end, color: new T.Color().setRGB(...color, T.SRGBColorSpace), strength, reach: point.reach ?? this.reach(point.rooms), rooms: point.rooms })),
      ...glow.map(q => ({ a: q.at, b: q.end, lift: q.figure ? 0.7 : 0, color: new T.Color(q.glow), strength: q.strength, reach: q.reach ?? 0.8, rooms: q.rooms })),
    ].slice(0, MAX_LIGHTS);
    s.nLight.value = all.length;
    all.forEach((l, i) => {
      s.la.value[i].set(l.a[0], l.a[2] + (l.lift ?? 0), l.a[1], l.reach);
      s.lb.value[i].set(l.b[0], l.b[2] + (l.lift ?? 0), l.b[1], this.mask(l.rooms));
      s.lcol.value[i].set(l.color.r, l.color.g, l.color.b).multiplyScalar(l.strength);
    });
    for (const [part, meshes] of this.parts) {
      const q = glow.find(d => d.item === part);
      for (const m of meshes) for (const x of [m.material].flat()) x.uniforms.own.value.set(q ? q.glow : 0).multiplyScalar(q ? 1.7 * q.strength : 0);
    }
    for (const [id, group] of this.figures) group.visible = active.has(id);
    this.draw();
  }

  reach(rooms) {
    return Math.min(3.2, Math.max(1.3, 0.62 * Math.max(...this.home.rooms.filter(r => rooms.includes(r.id)).flatMap(rects).flatMap(r => [r[2], r[3]]))));
  }

  // What is under a point of the card: the id of a figure or the name of a part.
  pick(x, y) {
    const ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2((x / this.size[0]) * 2 - 1, 1 - (y / this.size[1]) * 2), this.camera);
    const hit = ray.intersectObjects(this.scene.children).find(i => i.point.y <= this.home.cut && (!this.figures.has(i.object.userData.point) || i.object.parent.visible) && !([i.object.material].flat()[0].transparent && !i.object.userData.part));
    return hit?.object.userData;
  }

  // Where a point of the home is on the card, in pixels.
  project([x, y, z]) {
    const p = new T.Vector3(x, z, y).project(this.camera);
    return [((p.x + 1) * this.size[0]) / 2, ((1 - p.y) * this.size[1]) / 2];
  }

  draw() {
    if (this.gone) return;
    this.frame ??= requestAnimationFrame(() => {
      this.frame = null;
      if (!this.size) return;
      const angle = this.controls.getAzimuthalAngle();
      for (const { wall, mesh, height } of this.walls) mesh.scale.y = (isInFront(wall, this.home.rooms, angle) ? Math.min(height, 0.12) : height) + 0.12;
      this.renderer.render(this.scene, this.camera);
      this.changed();
    });
  }

  dispose() {
    this.gone = true;
    cancelAnimationFrame(this.frame);
    this.controls.dispose();
    free(this.scene);
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
