// The talk as a ring of light, turning like a record under a needle. One bar per word:
// length = pitch, depth = loudness, gap = pause, colour = section. Long talks wind into a spiral groove.
import { AdditiveBlending, BoxGeometry, BufferAttribute, CanvasTexture, Color, Group, InstancedMesh, Mesh, MeshBasicMaterial, Object3D, PerspectiveCamera, PlaneGeometry, Raycaster, Scene, Sprite, SpriteMaterial, SRGBColorSpace, Vector2, WebGLRenderer } from 'three';

const R = 6, TAU = Math.PI * 2, FULL = 0.965; // the unused part of the turn separates the end from the start
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createScene(canvas, { colors, labels, onPick, onHover, onScrub, inset, onLayout }) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Without a graphics chip the browser refuses this first request. Then draw a simpler ring.
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, failIfMajorPerformanceCaveat: true });
  const gpu = gl?.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER), soft = !gl || /swiftshader|llvmpipe|software|basic render/i.test(gpu);
  const renderer = new WebGLRenderer(gl ? { canvas, context: gl, alpha: true } : { canvas, alpha: true });
  renderer.setPixelRatio(soft ? 1 : Math.min(devicePixelRatio, 2));
  const scene = new Scene(), cam = new PerspectiveCamera(30, 1, 1, 200), tilt = new Group(), disc = new Group();
  scene.add(tilt); tilt.add(disc); canvas.style.touchAction = 'pan-y';

  // Light tubes: dark at the root, bright at the tip, sides a little darker. No lamps needed, so it runs on weak phones.
  const geo = new BoxGeometry(1, 1, 1, 1, 3, 1).translate(0, 0.5, 0.5), pos = geo.attributes.position, nor = geo.attributes.normal, shade = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) shade.fill((0.42 + 0.58 * pos.getY(i)) * (nor.getZ(i) > 0.5 ? 1 : nor.getY(i) > 0.5 ? 1 : 0.7), i * 3, i * 3 + 3);
  geo.setAttribute('color', new BufferAttribute(shade, 3));
  const tube = new MeshBasicMaterial({ vertexColors: true }), flat = new MeshBasicMaterial(), halo = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), f = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    f.addColorStop(0, '#ffffff'); f.addColorStop(0.35, '#ffffff55'); f.addColorStop(1, '#ffffff00'); g.fillStyle = f; g.fillRect(0, 0, 64, 64);
    return new MeshBasicMaterial({ map: new CanvasTexture(c), transparent: true, opacity: 0.2, blending: AdditiveBlending, depthWrite: false });
  })();
  const plane = new PlaneGeometry(1, 1).translate(0, 0.5, 0), base = new BoxGeometry(1, 0.09, 0.09).translate(0, 0, 0.05);
  const needle = new Mesh(new BoxGeometry(0.05, 3, 0.05).translate(0, 1.5, 1.2), new MeshBasicMaterial({ color: '#fff' })); needle.position.y = R - 0.55; needle.visible = false; tilt.add(needle);
  const wave = new InstancedMesh(geo, tube, 120); wave.visible = false; wave.frustumCulled = false; for (let i = 0; i < 120; i++) wave.setColorAt(i, new Color('#fff')); tilt.add(wave);

  let mesh, glow, track, tags = [], W = [], born = [], total = 1, turns = 1, t0 = 0, now = -1, hot = -1, ready = false, raf = 0, last = 0, dirty = true, spin = 0, spinTo = 0, lean = [0, 0], leanTo = [0, 0], mid = [0, 0], isLive = false;
  const o = new Object3D(), col = new Color(), wake = () => { dirty = true; if (ready && !raf) raf = requestAnimationFrame(tick); };
  const angle = (s) => ((s - t0) / total) * TAU * turns * FULL, reach = () => (turns > 1 ? 1.15 : 2.1), gapOf = () => (turns > 1 ? 1.5 : 0);
  const radius = (a) => R + (a / TAU) * gapOf() - (turns > 1 ? (turns - 1) * 0.4 : 0);
  function put(m, i, w, k, wide, tall, deep) { o.position.set(Math.sin(w.a) * w.r, Math.cos(w.a) * w.r, 0); o.rotation.set(0, 0, -w.a); o.scale.set(wide, Math.max(0.01, tall * k), deep); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }
  function place(i, k) {
    const w = W[i], big = i === now ? 1.18 : 1; put(mesh, i, w, k * big, w.wd * (i === now ? 1.6 : 1), w.h, w.d);
    if (glow) put(glow, i, w, k, w.wd + 0.75, w.h + 0.7, 1);
  }
  const paint = (i) => { const w = W[i], c = i === now ? col.set('#ffffff') : col.copy(w.c).multiplyScalar(i === hot ? 1.35 : now >= 0 && i > now ? 0.36 : 1); mesh.setColorAt(i, c); glow?.setColorAt(i, c); mesh.instanceColor.needsUpdate = true; if (glow) glow.instanceColor.needsUpdate = true; };

  function tag(text, color) {
    const c = document.createElement('canvas'), g = c.getContext('2d'), font = '700 44px "Anybody Variable", system-ui, sans-serif', lines = text.split(' '); g.font = font;
    c.width = Math.ceil(Math.max(...lines.map((l) => g.measureText(l).width))) + 12; c.height = 50 * lines.length + 10; g.font = font; g.fillStyle = color; g.textAlign = 'center'; lines.forEach((l, i) => g.fillText(l, c.width / 2, 42 + i * 50));
    const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace; const s = new Sprite(new SpriteMaterial({ map, transparent: true, depthTest: false })); s.userData = { w: c.width / 105, h: c.height / 105 }; return s;
  }

  // total lets a half-finished transcript fill only its share of the ring.
  function set(report, length, fresh = true) {
    for (const m of [mesh, glow, track]) if (m) { disc.remove(m); m.dispose(); }
    for (const s of tags) { tilt.remove(s); s.material.map.dispose(); s.material.dispose(); }
    const ws = report.units.flatMap((u) => u.words.map((w) => ({ ...w, section: u.section }))), had = fresh ? 0 : W.length, at = performance.now();
    t0 = length ? 0 : ws[0].s; total = Math.max(length || 0, ws.at(-1).e - t0, 4); turns = clamp(Math.ceil(total / 150), 1, 4);
    ws.forEach((w, i) => {
      const next = ws[i + 1]?.s ?? w.e; w.a = angle((w.s + w.e) / 2); w.r = radius(w.a); const per = (TAU * turns * FULL * w.r) / total;
      w.wd = Math.max(0.03, (w.e - w.s) * per * 0.86); w.span = Math.max(w.wd, (next - w.s) * per + 0.01); w.h = reach() * clamp(0.16 + ((w.st ?? -6) + 7) / 17, 0.1, 1); w.d = clamp(0.75 + (w.db || 0) * 0.1, 0.2, 1.7); w.c = new Color(colors[w.section] || '#6f6be0');
    });
    W = ws; now = hot = -1; needle.visible = false;
    const gapMs = Math.min(14, 1300 / W.length); born = W.map((_, i) => (still || soft || i < had ? 0 : at + (i - had) * gapMs));
    mesh = new InstancedMesh(geo, tube, W.length); track = new InstancedMesh(base, flat, W.length); glow = soft ? null : new InstancedMesh(plane, halo, W.length);
    for (const m of [mesh, track, glow]) if (m) m.frustumCulled = false;
    W.forEach((w, i) => { paint(i); place(i, born[i] ? 0 : 1); put(track, i, { a: angle((w.s + (ws[i + 1]?.s ?? w.e)) / 2), r: w.r - 0.2 }, 1, w.span, 1, 1); track.setColorAt(i, w.c); });
    tags = [];
    if (turns === 1) for (let i = 0; i < W.length;) { let j = i; while (W[j + 1]?.section === W[i].section) j++; if (W[j].a - W[i].a > 0.2 && W[i].section !== 'skip' && labels()[W[i].section]) { const s = tag(labels()[W[i].section], colors[W[i].section]); s.userData.a = (W[i].a + W[j].a) / 2; tags.push(s); } i = j + 1; }
    disc.add(mesh, track); if (tags.length) tilt.add(...tags); if (glow) disc.add(glow); mesh.computeBoundingSphere?.(); if (fresh) spin = spinTo = 0; layout();
  }

  // Fit the ring into the part of the stage the side panels leave free, and tell the page where its centre is.
  function layout() {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    const [l, t, r, b] = inset(), fw = Math.max(160, w - l - r), fh = Math.max(160, h - t - b), out = (turns > 1 ? R + turns * 1.1 : R + reach() + 0.9), per = Math.max((out + (turns > 1 ? 0 : 1.6)) / (fw / 2), (out * 1.86) / fh), tan = Math.tan((cam.fov * Math.PI) / 360);
    const dist = (per * h) / 2 / tan, cx = l + fw / 2, cy = t + fh / 2, grow = Math.min(1.3, Math.max(1, 30 * per)); for (const s of tags) s.scale.set(s.userData.w * grow, s.userData.h * grow, 1); mid = [cx, cy];
    cam.position.set(-(cx - w / 2) * per, (cy - h / 2) * per, dist); cam.far = dist * 2; cam.updateProjectionMatrix();
    onLayout(cx, cy, (radius(0) - 0.35) / per); wake();
  }

  let seen = 0, slow = 0, level = 0, prevTs = 0;
  function quality(ts) {
    const ms = ts - prevTs; prevTs = ts; if (level > 1 || ms > 4000) return;
    seen++; if (ms > 36) slow++; if (seen < 10) return;
    if (slow > 6) { level++; if (level === 1 && glow) glow.visible = false; else renderer.setPixelRatio(Math.min(1, devicePixelRatio)); }
    seen = slow = 0;
  }
  function tick(ts) {
    raf = -1; const dt = Math.min(0.05, (ts - last) / 1000 || 0.016), at = performance.now(); last = ts; let busy = false;
    if (mesh) { let any = false; for (let i = 0; i < W.length; i++) if (born[i]) { const k = clamp((at - born[i]) / 520, 0, 1); place(i, 1 - (1 - k) ** 4); any = true; if (k === 1) born[i] = 0; else busy = true; } if (any) { mesh.instanceMatrix.needsUpdate = dirty = true; if (glow) glow.instanceMatrix.needsUpdate = true; } }
    const e = still ? 1 : 1 - Math.exp(-dt * 7); if (Math.abs(spinTo - spin) > 0.0004) { spin += (spinTo - spin) * e; dirty = busy = true; }
    for (const i of [0, 1]) if (Math.abs(leanTo[i] - lean[i]) > 0.0006) { lean[i] += (leanTo[i] - lean[i]) * e * 0.6; dirty = busy = true; }
    // Labels stay upright and step aside by their own width, so they never sit on the bars.
    for (const s of tags) { const a = s.userData.a - spin, x = Math.sin(a), y = Math.cos(a), r = R + reach() + 0.3; s.position.set(x * (r + s.scale.x / 2), y * (r + s.scale.y / 2), 0.6); }
    disc.rotation.z = spin; tilt.rotation.set(-0.36 + lean[1], lean[0], 0);
    if (dirty) { dirty = false; quality(ts); renderer.render(scene, cam); }
    raf = busy || dirty ? requestAnimationFrame(tick) : 0;
  }

  function time(t, playing) {
    if (!mesh || isLive) return;
    if (!t && !playing) { if (now >= 0) { const p = now; now = -1; W.forEach((_, i) => paint(i)); place(p, 1); mesh.instanceMatrix.needsUpdate = true; } needle.visible = false; spinTo = 0; return wake(); }
    let i = W.findIndex((w) => t < w.e); if (i < 0) i = W.length - 1;
    spinTo = angle(clamp(t, t0, t0 + total)); needle.visible = true; needle.position.y = radius(spinTo) - 0.55;
    if (i !== now) { const p = now; now = i; if (p < 0) W.forEach((_, j) => paint(j)); else for (let j = Math.min(p, i); j <= Math.max(p, i); j++) paint(j); if (p >= 0) place(p, 1); if (!born[i]) place(i, 1); mesh.instanceMatrix.needsUpdate = true; if (glow) glow.instanceMatrix.needsUpdate = true; }
    wake();
  }
  // While listening or recording, the ring shows the incoming sound itself.
  function live(levels) {
    isLive = !!levels; wave.visible = isLive; disc.visible = !isLive; for (const s of tags) s.visible = !isLive; needle.visible = false;
    if (levels) for (let i = 0; i < 120; i++) { const v = levels[i < 60 ? i : 119 - i] ?? 0; put(wave, i, { a: ((i + 0.5) / 120) * TAU, r: R }, 1, 0.2, 0.08 + v * 2, 0.3 + v * 0.8); wave.setColorAt(i, col.setHSL(0.68 - v * 0.62, 0.95, 0.62)); }
    wave.instanceMatrix.needsUpdate = wave.instanceColor.needsUpdate = true; wake();
  }

  const ray = new Raycaster(), m2 = new Vector2(), box = () => canvas.getBoundingClientRect();
  const hit = (e) => { const b = box(); m2.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1); ray.setFromCamera(m2, cam); return mesh && !isLive ? (ray.intersectObject(mesh)[0]?.instanceId ?? -1) : -1; };
  const turn = (e) => { const b = box(); return Math.atan2(e.clientX - b.left - mid[0], mid[1] - (e.clientY - b.top)); };
  let down = null, was = 0;
  canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; was = turn(e); try { canvas.setPointerCapture(e.pointerId); } catch {} });
  canvas.addEventListener('pointermove', (e) => {
    if (e.buttons && down) { let d = turn(e) - was; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; was = turn(e); if (Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) onScrub((-d / (TAU * turns * FULL)) * total); return; }
    const i = hit(e); if (i !== hot) { const p = hot; hot = i; if (p >= 0) paint(p); if (i >= 0) paint(i); canvas.style.cursor = i >= 0 ? 'pointer' : 'grab'; wake(); } onHover(i >= 0 ? W[i] : null, e);
  });
  canvas.addEventListener('pointerleave', () => { onHover(null); });
  canvas.addEventListener('click', (e) => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6) { const i = hit(e); if (i >= 0) onPick(W[i]); } });
  if (!still && !soft && matchMedia('(hover:hover)').matches) canvas.parentElement.addEventListener('pointermove', (e) => { leanTo = [((e.clientX / innerWidth) - 0.5) * 0.3, ((e.clientY / innerHeight) - 0.5) * 0.18]; wake(); });
  new ResizeObserver(() => { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); cam.aspect = w / h; layout(); }).observe(canvas);
  setTimeout(() => { ready = true; wake(); });
  return { set, time, live, layout };
}
