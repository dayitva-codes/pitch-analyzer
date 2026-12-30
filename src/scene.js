// The 3D view. One block per word: height = pitch, depth = loudness, gap = pause, colour = section.
import {
  AmbientLight, CanvasTexture, Color, DirectionalLight, HemisphereLight, InstancedMesh, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshStandardMaterial, Object3D,
  PCFShadowMap, PerspectiveCamera, PlaneGeometry, Raycaster, Scene, ShadowMaterial, SphereGeometry, SRGBColorSpace, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const X = 3, ROW = 6.8; // units per second, units between rows

export function createScene(canvas, { colors, onPick, onHover, inset }) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // No GPU acceleration: skip the intro animation, shadows and extra resolution.
  const probe = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
  const gpu = probe && probe.getParameter(probe.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? probe.RENDERER), soft = !probe || /swiftshader|llvmpipe|software|basic render/i.test(gpu);
  probe?.getExtension('WEBGL_lose_context')?.loseContext();
  const renderer = new WebGLRenderer({ canvas, antialias: !soft, alpha: true });
  renderer.setPixelRatio(soft ? 1 : Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = !soft; renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene(), cam = new PerspectiveCamera(30, 1, 0.5, 900), ctl = new OrbitControls(cam, canvas);
  Object.assign(ctl, { enableDamping: !still, maxPolarAngle: 1.45, minDistance: 8, maxDistance: 320, zoomToCursor: true, enableZoom: false });
  canvas.style.touchAction = 'pan-y'; // let phones scroll past the canvas; sideways drags still turn the view
  const sun = new DirectionalLight('#fff4e0', 2.7);
  sun.castShadow = !soft; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.06; sun.shadow.radius = 4; sun.shadow.autoUpdate = false; // blocks stand still, so draw shadows only when they change
  scene.add(new HemisphereLight('#ffffff', '#3a55ff', 1.5), new AmbientLight('#ffffff', 0.35), sun, sun.target);
  const floor = new Mesh(new PlaneGeometry(1400, 1400), new ShadowMaterial({ opacity: 0.32, color: '#04104f' }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; if (!soft) scene.add(floor);
  const paintOf = (o) => (soft ? new MeshLambertMaterial({ color: o.color ?? '#ffffff' }) : new MeshStandardMaterial(o));
  const ball = new Mesh(new SphereGeometry(0.42, 24, 16), paintOf({ color: '#ffffff', roughness: 0.25 }));
  ball.visible = false; scene.add(ball);

  const o = new Object3D(), geo = new RoundedBoxGeometry(1, 1, 1, 3, 0.09), mat = paintOf({ roughness: 0.55 });
  let mesh, texts = [], W = [], rowS = 14, size = [40, 40], t0 = 0, grow = 1, dirty = true, frame = 0, follow = false, now = -1, hot = -1, goal = null, raf = 0, last = 0;

  const place = (w, k) => {
    o.position.set(w.x + w.wd / 2, (w.h * k) / 2, w.z); o.scale.set(w.wd, Math.max(0.02, w.h * k), w.d); o.updateMatrix();
  };
  const paint = (i, c) => { mesh.setColorAt(i, c); mesh.instanceColor.needsUpdate = true; dirty = true; };
  let ready = false;
  const wake = () => { dirty = true; if (ready && !raf) raf = requestAnimationFrame(tick); };

  function rowText(row, z, len) {
    const c = document.createElement('canvas'), px = soft ? 24 : 46, g = c.getContext('2d');
    c.width = Math.min(4096, len * px); c.height = 84 * (px / 46);
    const k = c.width / len, z1 = px / 46;
    let sec = null;
    for (const w of row) {
      g.fillStyle = '#ffffff'; g.font = `600 ${25 * z1}px "Red Hat Text Variable", system-ui, sans-serif`;
      g.fillText(w.w, (w.x - row.x0) * k, 28 * z1, Math.max(12, (w.slot - 0.12) * k));
      if (w.section !== sec) { sec = w.section; g.fillStyle = colors[sec] || '#fff'; g.font = `700 ${27 * z1}px "Red Hat Display Variable", system-ui, sans-serif`; g.fillText(w.first ? sec : '', (w.x - row.x0) * k, 66 * z1); }
    }
    const tex = new CanvasTexture(c); tex.colorSpace = SRGBColorSpace; tex.anisotropy = soft ? 1 : 8;
    const m = new Mesh(new PlaneGeometry(len, (84 / 46)), new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(row.x0 + len / 2, 0.03, z + 2.35); return m;
  }

  function set(report) {
    if (mesh) { scene.remove(mesh); mesh.dispose(); }
    for (const m of texts) { scene.remove(m); m.geometry.dispose(); m.material.map.dispose(); m.material.dispose(); }
    const ws = report.units.flatMap((u, ui) => u.words.map((w, i) => ({ ...w, ui, section: u.section, head: i === 0 })));
    const start = ws[0].s, dur = ws.at(-1).e - start, tall = canvas.clientWidth < canvas.clientHeight;
    rowS = Math.max(5, Math.sqrt((dur * ROW) / X) * (tall ? 0.72 : 1.08));
    const rows = [];
    let row = null, rs = 0, sec;
    for (const w of ws) {
      if (!row || w.s - rs > rowS) { row = []; rows.push(row); rs = w.s; }
      w.x = (w.s - rs) * X; w.wd = Math.max(0.22, (w.e - w.s) * X - 0.07); w.h = 0.7 + Math.max(0, Math.min(16, (w.st ?? -5) + 7)) * 0.27;
      w.d = Math.max(0.5, Math.min(2.6, 1.5 + (w.db || 0) * 0.13)); w.first = w.section !== sec; sec = w.section; row.push(w);
    }
    const len = Math.max(...rows.map((r) => r.at(-1).x + r.at(-1).wd)) + 0.5, deep = rows.length * ROW;
    rows.forEach((r, ri) => {
      r.x0 = -len / 2;
      r.forEach((w, i) => { w.x -= len / 2; w.z = ri * ROW - deep / 2 + 1.5; });
      r.forEach((w, i) => { w.slot = (r[i + 1]?.x ?? len / 2 + 1) - w.x; });
    });
    W = ws; size = [len, deep];
    mesh = new InstancedMesh(geo, mat, W.length); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
    W.forEach((w, i) => { w.c = new Color(colors[w.section] || '#fff'); mesh.setColorAt(i, w.c); });
    texts = rows.map((r, ri) => rowText(r, ri * ROW - deep / 2 + 1.5, len)); scene.add(mesh, ...texts);
    const R = Math.max(len, deep) * 0.75, sc = sun.shadow.camera;
    sun.position.set(-R * 0.55, R * 1.2, R * 0.35); Object.assign(sc, { left: -R, right: R, top: R, bottom: -R, near: 1, far: R * 4 }); sc.updateProjectionMatrix();
    now = hot = -1; ball.visible = false; grow = still || soft ? 1 : 0; t0 = performance.now(); overview(true);
    if (ready) wake(); else renderer.compileAsync(scene, cam).catch(() => {}).then(() => setTimeout(() => { ready = true; t0 = performance.now(); wake(); }));
  }

  // Fit the whole pitch in the part of the canvas that the intro panel leaves free.
  function overview(jump) {
    const [l, t, r, b] = inset(), w = canvas.clientWidth, h = canvas.clientHeight, fw = Math.max(120, w - l - r), fh = Math.max(120, h - t - b);
    const [len, deep] = size, tan = Math.tan((cam.fov * Math.PI) / 360), pitch = 0.95;
    const dist = Math.max((len / 2 / tan) * (h / fw), ((deep * Math.sin(pitch)) / 2 / tan) * (h / fh)) * 1.02 + deep * 0.12;
    const per = (2 * tan * dist) / h, cx = -((l - r) / 2) * per, cz = (((t - b) / 2) * -per) / Math.sin(pitch);
    fly(new Vector3(cx, 0, cz), new Vector3(cx, Math.sin(pitch) * dist, cz + Math.cos(pitch) * dist), jump);
  }
  function fly(target, pos, jump) { if (jump || still) { ctl.target.copy(target); cam.position.copy(pos); goal = null; ctl.update(); } else goal = { target, pos }; wake(); }
  function near(w) { const p = new Vector3(w.x + 2, 1.4, w.z), back = canvas.clientWidth < 700 ? 27 : 24; fly(p, new Vector3(p.x - 2, back * 0.95, p.z + back * 0.8)); }

  // Weak GPUs: after a run of slow frames, drop resolution first, then shadows.
  let seen = 0, slow = 0, level = 0, prevTs = 0;
  function quality(ts) {
    const ms = ts - prevTs; prevTs = ts;
    if (level > 1 || ms > 4000) return;
    seen++; if (ms > 36) slow++;
    if (seen < 8) return;
    if (slow > 5) { level++; if (level === 1) renderer.setPixelRatio(Math.min(1, devicePixelRatio)); else { renderer.setPixelRatio(0.75); sun.castShadow = false; } }
    seen = slow = 0;
  }

  function tick(ts) {
    raf = -1; // busy: wake() inside this frame must not schedule a second one
    const dt = Math.min(0.05, (ts - last) / 1000 || 0.016); last = ts;
    if (grow < 1 && mesh) {
      grow = Math.min(1, (performance.now() - t0) / 1500);
      W.forEach((w, i) => { const k = Math.max(0, Math.min(1, grow * 2.2 - (i / W.length) * 1.2)); place(w, 1 - (1 - k) ** 3); mesh.setMatrixAt(i, o.matrix); });
      mesh.instanceMatrix.needsUpdate = dirty = true; if (frame++ % 3 === 0) sun.shadow.needsUpdate = true;
    } else if (grow === 1 && mesh) {
      W.forEach((w, i) => { place(w, 1); mesh.setMatrixAt(i, o.matrix); }); mesh.instanceMatrix.needsUpdate = sun.shadow.needsUpdate = true; mesh.computeBoundingSphere(); grow = 2; dirty = true;
    }
    if (goal) {
      const k = 1 - Math.exp(-dt * 4); ctl.target.lerp(goal.target, k); cam.position.lerp(goal.pos, k); dirty = true;
      if (cam.position.distanceTo(goal.pos) < 0.05) goal = null;
    }
    const moved = ctl.update();
    const again = dirty || moved;
    if (again) { dirty = false; quality(ts); renderer.render(scene, cam); }
    raf = again || goal || grow < 2 ? requestAnimationFrame(tick) : 0;
  }

  // Playback: a ball hops from word to word, and the camera travels with it when following.
  function time(t, playing) {
    if (!mesh) return;
    let i = W.findIndex((w) => t < w.e); if (i < 0) i = W.length - 1;
    const w = W[i], p = W[i - 1] && W[i - 1].z === w.z ? W[i - 1] : w, inWord = t >= w.s, k = inWord ? (t - w.s) / (w.e - w.s) : 0;
    const gap = Math.max(0.01, w.s - p.e), g = inWord ? 1 : Math.max(0, Math.min(1, (t - p.e) / gap));
    const x = inWord ? w.x + w.wd * k : p.x + p.wd + (w.x - p.x - p.wd) * g, y = inWord ? w.h : p.h + (w.h - p.h) * g;
    ball.visible = true; ball.position.set(x, y + 0.45 + Math.sin(Math.PI * (inWord ? k : g)) * (inWord ? 0.7 : Math.min(2, gap * 2)), w.z);
    if (i !== now) { if (now >= 0) paint(now, W[now].c); now = i; paint(i, new Color('#ffffff')); if (follow && playing) near(w); }
    wake();
  }

  const ray = new Raycaster(), m2 = new Vector2();
  const hit = (e) => { const b = canvas.getBoundingClientRect(); m2.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1); ray.setFromCamera(m2, cam); return mesh ? (ray.intersectObject(mesh)[0]?.instanceId ?? -1) : -1; };
  let down = null;
  canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; goal = null; wake(); });
  canvas.addEventListener('pointermove', (e) => {
    if (e.buttons) { wake(); return; }
    const i = hit(e); if (i === hot) { if (i >= 0) onHover(W[i], e); return; }
    if (hot >= 0 && hot !== now) paint(hot, W[hot].c);
    hot = i; if (i >= 0) paint(i, W[i].c.clone().lerp(new Color('#fff'), 0.5));
    canvas.style.cursor = i >= 0 ? 'pointer' : 'grab'; onHover(i >= 0 ? W[i] : null, e); wake();
  });
  canvas.addEventListener('pointerleave', () => onHover(null));
  canvas.addEventListener('click', (e) => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6) { const i = hit(e); if (i >= 0) onPick(W[i]); } });
  ctl.addEventListener('change', wake);
  const ro = new ResizeObserver(() => {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); if (!follow) overview(true); wake();
  });
  ro.observe(canvas);

  return {
    set, time, overview: () => overview(),
    follow(v) { follow = v; if (v && now >= 0) near(W[now]); else if (!v) overview(); },
    zoom(k) { goal = null; cam.position.sub(ctl.target).multiplyScalar(k).add(ctl.target); wake(); },
    hideBall() { ball.visible = false; if (now >= 0) { paint(now, W[now].c); now = -1; } wake(); },
  };
}
