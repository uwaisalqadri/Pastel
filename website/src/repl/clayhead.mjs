import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const SY_LOW = 1.07;
const SY_TOP = 1.0;
const SZ = 1;
const CHIN = SY_LOW;
const SKIN = '#c99283';
const HAIR = '#171413';
const POS_KEY = 'clayhead-pos';
const SIZE = 200;
const KICK = /(^|_)(bd|kick)/i;
const SNARE = /(^|_)(sd|snare|cp|clap|rim)/i;

const syAt = (y) => (y < 0 ? SY_LOW : SY_TOP);

const surface = (x, y, lift = 0.012) => {
  const yy = y / syAt(y);
  const z = SZ * Math.sqrt(Math.max(0, 1 - x * x - yy * yy));
  return new THREE.Vector3(x, y, z + lift);
};

const normalAt = (p) => new THREE.Vector3(p.x, p.y / (syAt(p.y) * syAt(p.y)), p.z / (SZ * SZ)).normalize();

const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const skullify = (g, grow = 1) => {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = grow * (1 + 0.004 * Math.sin(3 * x + 1) * Math.sin(2.5 * y + 2) * Math.sin(3 * z));
    p.setXYZ(i, x * k, y * syAt(y) * k, z * SZ * k);
  }
  g.computeVertexNormals();
  return g;
};

const sideHair = () => {
  const ROWS = 60;
  const COLS = 180;
  const pos = [];
  const index = [];
  for (let r = 0; r <= ROWS; r++) {
    const y = -0.01 + 1.01 * (r / ROWS);
    const ring = Math.sqrt(Math.max(0, 1 - y * y));
    const edge = 0.9 + 0.15 * Math.min(1, Math.max(0, (0.5 - y) / 0.5));
    for (let c = 0; c <= COLS; c++) {
      const ang = edge + (Math.PI * 2 - 2 * edge) * (c / COLS);
      pos.push(Math.sin(ang) * ring, y, Math.cos(ang) * ring);
    }
  }
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const a = r * (COLS + 1) + c;
      const b = a + COLS + 1;
      index.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  return skullify(g, 1.014);
};

const HX = 1.36;
const HZ = HX;
const HZ0 = 0;
const hairTop = (s) => 0.76 + 0.83 * Math.sqrt(Math.max(0, 1 - s * s));
const hairBot = (s) => 1.0 - 0.5 * Math.sqrt(Math.max(0, 1 - s * s)) - 0.25 * s * s;
const insideSkull = (v) => v.x * v.x + (v.y / syAt(v.y)) ** 2 + (v.z / SZ) ** 2 < 1.02;

const coil = (rand, pos, n, shrink) => {
  const up = new THREE.Vector3(0, 1, 0);
  const tilt = new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(0.7);
  const nn = n.clone().add(tilt).normalize();
  const u = new THREE.Vector3().crossVectors(nn, Math.abs(nn.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : up).normalize();
  const v = new THREE.Vector3().crossVectors(nn, u);
  const r0 = (0.13 + rand() * 0.09) * shrink;
  const aspect = 1 + rand() * 0.35;
  const [p1, p2, p3, spin] = [rand() * 6.28, rand() * 6.28, rand() * 6.28, rand() * 6.28];
  const pts = [];
  for (let i = 0; i < 40; i++) {
    const t = (i / 40) * Math.PI * 2;
    const rr = r0 * (1 + 0.1 * Math.sin(2 * t + p1) + 0.05 * Math.sin(3 * t + p2));
    const lx = rr * Math.cos(t) * aspect;
    const ly = rr * Math.sin(t);
    const cx = lx * Math.cos(spin) - ly * Math.sin(spin);
    const cy = lx * Math.sin(spin) + ly * Math.cos(spin);
    pts.push(pos.clone().addScaledVector(u, cx).addScaledVector(v, cy).addScaledVector(nn, r0 * 0.14 * Math.sin(t + p3)));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 64, 0.029, 10, true);
};

const hairCoils = () => {
  const rand = rng(11);
  const tubes = [];
  while (tubes.length < 320) {
    const a = rand() * Math.PI * 2;
    const under = rand() < 0.25;
    const s = under ? 0.55 + 0.45 * Math.sqrt(rand()) : Math.sqrt(rand());
    const y = under ? hairBot(s) : hairTop(s);
    const pos = new THREE.Vector3(HX * s * Math.cos(a), y, HZ * s * Math.sin(a) + HZ0);
    if (under && insideSkull(pos)) continue;
    const n = new THREE.Vector3(pos.x / HX, (y - 1) / 0.6, (pos.z - HZ0) / HZ).normalize();
    pos.addScaledVector(n, -rand() * 0.12);
    tubes.push(coil(rand, pos, n, 1 - 0.25 * s * s));
  }
  return mergeGeometries(tubes);
};

const backCoils = () => {
  const rand = rng(29);
  const tubes = [];
  while (tubes.length < 540) {
    const side = rand() - 0.5;
    const ang = Math.PI + side * 2.7;
    const y = -0.38 + 1.33 * Math.sqrt(rand());
    const ring = Math.sqrt(Math.max(0, 1 - y * y));
    const p = new THREE.Vector3(Math.sin(ang) * ring, y * syAt(y), Math.cos(ang) * ring * SZ);
    const n = normalAt(p);
    const edge = Math.min(1, (0.5 - Math.abs(side)) / 0.18, (y + 0.38) / 0.35);
    const rise = Math.min(1, Math.max(0, (y - 0.3) / 0.55));
    const depth = (0.35 + 0.25 * rise * rise * (3 - 2 * rise)) * Math.sqrt(Math.max(0, edge));
    const under = rand() < 0.25;
    p.addScaledVector(n, under ? 0.06 + rand() * depth * 0.7 : depth + 0.04 - rand() * 0.12);
    tubes.push(coil(rand, p, n, 1 - 0.25 * (1 - edge)));
  }
  return mergeGeometries(tubes);
};

const line = (pts, radius, closed = false, lift = 0.012) =>
  new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(pts.map(([x, y]) => surface(x, y, lift)), closed),
    pts.length * 8,
    radius,
    8,
    closed,
  );

const steps = (n) => Array.from({ length: n + 1 }, (_, i) => i / n);
const mirror = (pts, side) => pts.map(([x, y]) => [x * side, y]);

const BROW = { inner: 0.17, outer: 0.69, cy: 0.245, hh: 0.078, slope: 0.022 };
const browParts = (side) => {
  const cx = (BROW.inner + BROW.outer) / 2;
  const hw = (BROW.outer - BROW.inner) / 2;
  const at = (u, f) => [cx + hw * u, BROW.cy + BROW.hh * (1 - 0.12 * u) * f + BROW.slope * u + 0.012 * (1 - u * u)];
  const outline = steps(56)
    .slice(0, -1)
    .map((k) => {
      const t = k * Math.PI * 2;
      return at(0.98 * Math.cos(t), Math.sin(t) * (1 - 0.15 * Math.cos(t)));
    });
  const scribble = steps(120).map((k) => {
    const t = k * Math.PI * 2 * 4.5 + 0.6 * Math.sin(k * 9);
    const f = (0.6 + 0.18 * Math.sin(k * 13)) * Math.sin(t);
    return at(-0.74 + 1.42 * k + 0.12 * Math.cos(t) + 0.42 * f, f);
  });
  return [line(mirror(outline, side), 0.012, true), line(mirror(scribble, side), 0.0105)];
};

const EYE = { inner: 0.214, outer: 0.64, cy: 0.005 };
const eu = (u, y) => [EYE.inner + (EYE.outer - EYE.inner) * u, EYE.cy + y];

const EYE_STROKES = {
  1: [
    [[0.12, 0.06], [0.45, 0.075], [0.8, 0.065], [0.97, 0.042], [1.03, 0.012], [1.0, -0.012]],
    [[0.14, 0.055], [0.03, 0.035], [0.0, 0.002], [0.05, -0.034], [0.3, -0.055], [0.6, -0.05]],
    [[0.68, -0.066], [0.86, -0.052], [0.99, -0.022]],
  ],
  [-1]: [
    [[0.86, 0.056], [0.5, 0.075], [0.15, 0.066], [0.02, 0.036], [0.03, -0.008], [0.12, -0.04]],
    [[0.97, 0.034], [1.03, -0.006], [0.9, -0.045], [0.55, -0.058], [0.3, -0.055]],
  ],
};

const PUPIL_U = { 1: 0.5, [-1]: 0.45 };

const eyeParts = (side) => [
  ...EYE_STROKES[side].map((st) => line(mirror(st.map(([u, y]) => eu(u, y)), side), 0.0115)),
  line(
    mirror(
      steps(28)
        .slice(0, -1)
        .map((k) => {
          const t = k * Math.PI * 2;
          const [x, y] = eu(PUPIL_U[side], 0.036);
          return [x + 0.022 * Math.sin(t), y + 0.036 * Math.cos(t)];
        }),
      side,
    ),
    0.0105,
    true,
  ),
];

const mat = (color, roughness) => new THREE.MeshStandardMaterial({ color, roughness });

function buildHead() {
  const skin = mat(SKIN, 0.85);
  const ink = mat(HAIR, 0.5);
  const mesh = (geo, material, pos, scale, rot) => {
    const m = new THREE.Mesh(geo, material);
    if (pos) m.position.copy(pos);
    if (scale) m.scale.set(...scale);
    if (rot) m.rotation.set(...rot);
    return m;
  };
  const ball = (w, h) => new THREE.SphereGeometry(1, w, h);

  const pose = new THREE.Group();
  const head = new THREE.Group();
  head.position.y = CHIN;
  pose.add(head);

  head.add(mesh(skullify(new THREE.SphereGeometry(1, 160, 120)), skin));
  head.add(mesh(sideHair(), mat('#1f1b19', 0.5)));
  for (const s of [-1, 1]) head.add(mesh(ball(32, 24), skin, new THREE.Vector3(s, 0.07, -0.03), [0.1, 0.2, 0.15], [0, s * 0.75, s * -0.08]));
  head.add(mesh(ball(24, 16), skin, surface(-0.01, -0.22, -0.02), [0.045, 0.1, 0.035]));

  const face = new THREE.Group();
  face.add(
    mesh(
      mergeGeometries([
        ...browParts(1),
        ...browParts(-1),
        ...eyeParts(1),
        ...eyeParts(-1),
        line([[-0.02, -0.17], [-0.022, -0.25], [-0.022, -0.32], [-0.005, -0.343], [0.035, -0.345]], 0.013),
        line([[-0.18, -0.572], [0, -0.578], [0.18, -0.572]], 0.016),
      ]),
      ink,
    ),
  );
  for (const side of [-1, 1]) {
    const [x, y] = eu(PUPIL_U[side], 0.034);
    const p = surface(side * x, y, 0.004);
    const m = mesh(ball(20, 14), ink, p, [0.018, 0.03, 0.012]);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normalAt(p));
    face.add(m);
  }
  head.add(face);
  head.add(mesh(ball(48, 32), mat(HAIR, 0.7), new THREE.Vector3(0, 1.0, HZ0), [1.0, 0.4, 1.0]));
  const coils = new THREE.Group();
  coils.add(mesh(hairCoils(), mat('#1b1817', 0.32)));
  coils.add(mesh(backCoils(), mat('#1b1817', 0.32)));
  head.add(coils);

  const boil = (n, amt) => {
    const r = rng(n + 1);
    const j = () => (r() - 0.5) * 0.006 * amt;
    head.scale.set(1 + j(), 1 + j(), 1 + j());
    face.position.set(j(), j(), 0);
    coils.rotation.set(j() * 2, j() * 2, j() * 2);
  };
  return { pose, boil };
}

function readPos() {
  try {
    const p = JSON.parse(localStorage.getItem(POS_KEY));
    if (Number.isFinite(p?.x) && Number.isFinite(p?.y)) return { size: SIZE, ...p };
  } catch {}
  return { x: innerWidth - SIZE - 24, y: innerHeight - SIZE - 24, size: SIZE };
}

function mount() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  const el = renderer.domElement;
  Object.assign(el.style, { display: 'block', pointerEvents: 'none' });
  const box = document.createElement('div');
  Object.assign(box.style, { position: 'fixed', zIndex: 60, userSelect: 'none', pointerEvents: 'none' });
  const hit = document.createElement('div');
  hit.title = 'drag me';
  Object.assign(hit.style, {
    position: 'absolute', left: '22%', top: '10%', width: '56%', height: '62%', borderRadius: '50%',
    cursor: 'grab', touchAction: 'none', pointerEvents: 'auto',
  });
  const grip = document.createElement('div');
  grip.title = 'resize';
  Object.assign(grip.style, {
    position: 'absolute', right: '-4px', bottom: '-4px', width: '10px', height: '10px', cursor: 'nwse-resize', touchAction: 'none',
    borderRight: '3px solid currentColor', borderBottom: '3px solid currentColor', borderRadius: '0 0 4px 0', opacity: 0, transition: 'opacity .2s',
  });
  hit.append(grip);
  box.append(el, hit);
  hit.addEventListener('pointerenter', () => (grip.style.opacity = 0.5));
  hit.addEventListener('pointerleave', () => (grip.style.opacity = 0));

  let pos = readPos();
  const place = ({ x, y, size }) => {
    size = Math.round(Math.min(Math.max(size, 80), innerWidth, innerHeight, 800));
    x = Math.min(Math.max(x, 0), innerWidth - size);
    y = Math.min(Math.max(y, 0), innerHeight - size);
    Object.assign(box.style, { left: x + 'px', top: y + 'px', width: size + 'px', height: size + 'px' });
    if (size !== pos.size || !el.style.width) renderer.setSize(size, size);
    return { x, y, size };
  };
  pos = place(pos);
  document.body.appendChild(box);
  const save = () => {
    try {
      localStorage.setItem(POS_KEY, JSON.stringify(pos));
    } catch {}
  };

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#cdbcb0', 1.05));
  for (const [p, i, c] of [
    [[-4.5, 1.2, 4.5], 2.1, '#fff4ea'],
    [[4, 0.5, 4], 0.2, '#ffffff'],
    [[0, 3, -5], 0.6, '#ffffff'],
  ]) {
    const l = new THREE.DirectionalLight(c, i);
    l.position.set(...p);
    scene.add(l);
  }
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.z = 10;
  const { pose, boil } = buildHead();
  pose.position.y = -1.3;
  scene.add(pose);

  let mouse = { x: pos.x + pos.size / 2, y: pos.y + pos.size / 2 };
  let drag = null;
  let resize = null;
  const look = { yaw: 0, pitch: 0 };
  addEventListener('pointermove', (e) => (mouse = { x: e.clientX, y: e.clientY }), { passive: true });
  hit.addEventListener('pointerdown', (e) => {
    drag = { dx: e.clientX - pos.x, dy: e.clientY - pos.y };
    hit.setPointerCapture(e.pointerId);
    hit.style.cursor = 'grabbing';
  });
  hit.addEventListener('pointermove', (e) => drag && (pos = place({ ...pos, x: e.clientX - drag.dx, y: e.clientY - drag.dy })));
  const drop = () => {
    if (!drag) return;
    drag = null;
    hit.style.cursor = 'grab';
    save();
  };
  hit.addEventListener('pointerup', drop);
  hit.addEventListener('pointercancel', drop);
  grip.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    resize = { x: e.clientX, y: e.clientY, size: pos.size };
    grip.setPointerCapture(e.pointerId);
  });
  grip.addEventListener('pointermove', (e) => {
    if (!resize) return;
    pos = place({ ...pos, size: resize.size + Math.max(e.clientX - resize.x, e.clientY - resize.y) });
  });
  const stopResize = () => resize && ((resize = null), save());
  grip.addEventListener('pointerup', stopResize);
  grip.addEventListener('pointercancel', stopResize);
  addEventListener('resize', () => (pos = place(pos)));

  const clamp = (v, m) => Math.max(-m, Math.min(m, v));
  let lastBoil = -1;
  let groove = 0;
  let last = null;
  let kickAt = -1e9;
  let snareAt = -1e9;
  let hitAt = -1e9;
  let side = 1;
  renderer.setAnimationLoop((t) => {
    const dx = (mouse.x - pos.x - pos.size / 2) / (innerWidth / 2);
    const dy = (mouse.y - pos.y - pos.size / 2) / (innerHeight / 2);
    look.yaw += (clamp(dx * 1.1, 0.75) - look.yaw) * 0.12;
    look.pitch += (clamp(dy * 0.8, 0.45) - look.pitch) * 0.12;
    const sched = window.strudelMirror?.repl?.scheduler;
    const now = sched?.started ? sched.now() - (sched.latency ?? 0) * sched.cps : null;
    if (now !== null && last !== null && now > last && now - last < 0.5) {
      try {
        for (const hap of sched.pattern?.queryArc(last, now, { _cps: sched.cps }) ?? []) {
          if (!hap.hasOnset() || hap.whole.begin < last) continue;
          const name = String(hap.value?.s ?? '');
          if (KICK.test(name)) (kickAt = t), (hitAt = t);
          else if (SNARE.test(name)) (snareAt = t), (hitAt = t), (side = -side);
        }
      } catch {}
    }
    last = now;
    groove += ((now !== null && t - hitAt < 1500 ? 1 : 0) - groove) * 0.06;
    const k = groove * Math.exp(-(t - kickAt) / 130);
    const sn = groove * Math.exp(-(t - snareAt) / 160);
    const beat = now === null ? 0 : now * 4;
    const sway = groove * Math.sin((beat * Math.PI) / 2);
    pose.position.set(sway * 0.12, -1.3 - 0.14 * k - 0.05 * sn, 0);
    pose.scale.set(1 + 0.02 * k, 1 - 0.03 * k, 1 + 0.02 * k);
    pose.rotation.set(look.pitch + 0.05 + 0.12 * k + 0.04 * sn, look.yaw + sway * 0.06, -look.yaw * 0.08 - sway * 0.06 - side * 0.06 * sn);
    const n = Math.floor(t / 83);
    if (n !== lastBoil) boil((lastBoil = n), groove);
    renderer.render(scene, camera);
  });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
else mount();
