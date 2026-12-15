/**
 * 3D-сцена главной: логотип семьи, вокруг — хромовые орбиты и четырёхлучевые звёзды, в воздухе искры.
 * Модуль тяжёлый (three.js), его подгружает HeroScene уже после отрисовки страницы.
 */
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  type Material,
  type Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Points,
  PointsMaterial,
  Scene,
  SRGBColorSpace,
  type Texture,
  TextureLoader,
  TorusGeometry,
  Vector3,
  WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';

export type SceneTheme = { star: string; ring: string; spark: string; tint: string; tint2: string; irid: number };

export type HeroSceneApi = {
  setTheme: (t: SceneTheme) => void;
  setRunning: (on: boolean) => void;
  layout: () => void;
  dispose: () => void;
};

type Options = {
  canvas: HTMLCanvasElement;
  /** Квадрат на странице, куда встаёт логотип: сцена подстраивается под его место и размер. */
  focus: HTMLElement;
  logoUrl: string;
  theme: SceneTheme;
  small: boolean;
  onReady: () => void;
  onLost: () => void;
};

/** Сколько единиц сцены помещается в квадрат focus: логотип 2.7 + орбиты вокруг. */
const SCENE = 4.8;
const LOGO = 2.7;
const CAM_Z = 9;

/** Контур четырёхлучевой звезды: острые концы, вогнутые стороны. Обход по часовой стрелке. */
function starOutline(n = 96, k = 0.1): [number, number][] {
  const tips: [number, number][] = [[0, 1], [1, 0], [0, -1], [-1, 0]];
  const ctrl: [number, number][] = [[k, k], [k, -k], [-k, -k], [-k, k]];
  const out: [number, number][] = [];
  const per = n / 4;
  for (let s = 0; s < 4; s++) {
    const a = tips[s];
    const b = tips[(s + 1) % 4];
    const c = ctrl[s];
    for (let i = 0; i < per; i++) {
      const t = i / per;
      const u = 1 - t;
      out.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]);
    }
  }
  return out;
}

/** Объёмная звезда: две «пирамиды» (спереди и сзади) на общем контуре. Края острые, грани выпуклые. */
function starGeometry(depth = 0.3): BufferGeometry {
  const ring = starOutline();
  const n = ring.length;
  const pos: number[] = [];
  const idx: number[] = [];
  for (const side of [1, -1]) {
    const base = pos.length / 3;
    pos.push(0, 0, depth * side);
    for (const [x, y] of ring) pos.push(x, y, 0);
    for (let i = 0; i < n; i++) {
      const a = base + 1 + i;
      const b = base + 1 + ((i + 1) % n);
      if (side > 0) idx.push(base, b, a);
      else idx.push(base, a, b);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Мягкое круглое пятно для искр и свечения. */
function dotTexture(size = 64): Texture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const r = size / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Студия для отражений: тёмная комната, белые световые полосы и цветные — под тему. */
function studio(t: SceneTheme): Scene {
  const s = new Scene();
  s.background = new Color('#040406');
  const box = new BoxGeometry(1, 1, 1);
  const panel = (color: string, power: number, p: [number, number, number], k: [number, number, number]) => {
    const m = new Mesh(box, new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power) }));
    m.position.set(...p);
    m.scale.set(...k);
    s.add(m);
  };
  panel('#ffffff', 7, [0, 7, 1], [12, 0.5, 2.5]);
  panel('#ffffff', 5, [-7, 1.5, 3], [0.5, 7, 3]);
  panel('#ffffff', 3.5, [7, -1, 2], [0.4, 6, 2]);
  panel('#ffffff', 1.6, [0, 0, 9], [7, 4, 0.4]);
  panel(t.tint, 6, [0, -6, 3], [10, 0.6, 7]);
  panel(t.tint2, 4, [5, 4, -7], [5, 4, 0.5]);
  panel(t.tint, 3, [-6, -3, -6], [4, 4, 0.5]);
  return s;
}

function disposeTree(root: Object3D) {
  root.traverse((o) => {
    const m = o as Mesh;
    m.geometry?.dispose();
    const mats = (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) as (Material & { map?: Texture | null })[];
    for (const mat of mats) {
      mat.map?.dispose();
      mat.dispose();
    }
  });
}

export function createHeroScene(o: Options): HeroSceneApi {
  const { canvas, focus } = o;
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, o.small ? 1.5 : 1.75));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 0.1, 80);
  camera.position.set(0, 0, CAM_Z);
  const camPos = new Vector3(0, 0, CAM_Z);

  const pmrem = new PMREMGenerator(renderer);
  let env: WebGLRenderTarget | null = null;

  const root = new Group();
  scene.add(root);

  // Свечение за логотипом
  const dot = dotTexture();
  const glowMat = new MeshBasicMaterial({ map: dot, transparent: true, opacity: 0.5, blending: AdditiveBlending, depthWrite: false, toneMapped: false });
  const glow = new Mesh(new PlaneGeometry(6.4, 6.4), glowMat);
  glow.position.z = -1.4;
  root.add(glow);

  // Логотип
  const logoMat = new MeshBasicMaterial({ transparent: true, alphaTest: 0.03, toneMapped: false, opacity: 0 });
  const logo = new Mesh(new PlaneGeometry(LOGO, LOGO), logoMat);
  root.add(logo);

  // Материалы: хром с радужной плёнкой
  const starMat = new MeshPhysicalMaterial({
    metalness: 1,
    roughness: 0.1,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    iridescenceIOR: 1.7,
    iridescenceThicknessRange: [160, 560],
  });
  const ringMat = new MeshPhysicalMaterial({ metalness: 1, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.1, iridescenceIOR: 1.5 });
  const starGeo = starGeometry();

  // Орбиты, как кольцо на логотипе, и звёзды на них
  const orbits = [
    { r: 1.78, tube: 0.017, rot: [1.18, 0.34, -0.55] as const, speed: 0.3, scale: 0.27, phase: 0.6 },
    { r: 2.25, tube: 0.009, rot: [1.4, -0.48, 0.72] as const, speed: -0.19, scale: 0.17, phase: 3.4 },
  ].map((d) => {
    const g = new Group();
    g.rotation.set(d.rot[0], d.rot[1], d.rot[2]);
    g.add(new Mesh(new TorusGeometry(d.r, d.tube, 12, o.small ? 160 : 240), ringMat));
    const star = new Mesh(starGeo, starMat);
    star.scale.setScalar(d.scale);
    g.add(star);
    root.add(g);
    return { ...d, star };
  });

  // Звёзды в воздухе
  const floaters = (
    [
      [-2.5, 1.55, 0.6, 0.42],
      [2.6, 1.75, -1.3, 0.22],
      [2.75, -1.35, 0.8, 0.3],
      [-2.3, -1.75, 0.7, 0.18],
      [0.5, 2.7, -2.2, 0.1],
      [-4.2, 0.2, -2.6, 0.1],
      [4.1, 0.4, -2.9, 0.11],
      [-6.5, 1.9, -3.5, 0.12],
      [-8.5, -1.4, -3, 0.09],
    ] as const
  ).map(([x, y, z, s], i) => {
    const m = new Mesh(starGeo, starMat);
    m.position.set(x, y, z);
    m.scale.setScalar(s);
    root.add(m);
    return { m, y, spin: 0.35 + (i % 4) * 0.12, bob: 0.08 + (i % 3) * 0.04, phase: i * 1.7 };
  });

  // Искры
  const N = o.small ? 140 : 280;
  const sparkPos = new Float32Array(N * 3);
  const sparkCol = new Float32Array(N * 3);
  const sparkSpeed = new Float32Array(N);
  const sparkPhase = new Float32Array(N);
  const sparkGeo = new BufferGeometry();
  sparkGeo.setAttribute('position', new BufferAttribute(sparkPos, 3));
  sparkGeo.setAttribute('color', new BufferAttribute(sparkCol, 3));
  const sparkMat = new PointsMaterial({ size: 0.055, map: dot, vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending, sizeAttenuation: true, toneMapped: false });
  const sparks = new Points(sparkGeo, sparkMat);
  scene.add(sparks);
  const sparkColor = new Color();
  // Видимая область на глубине логотипа (обновляется в layout)
  const view = { l: -6, r: 6, t: 4, b: -4 };
  const seedSpark = (i: number, anyY: boolean) => {
    sparkPos[i * 3] = view.l - 0.5 + Math.random() * (view.r - view.l + 1);
    sparkPos[i * 3 + 1] = anyY ? view.b + Math.random() * (view.t - view.b) : view.b - 0.3;
    sparkPos[i * 3 + 2] = -3.5 + Math.random() * 5;
    sparkSpeed[i] = 0.06 + Math.random() * 0.18;
    sparkPhase[i] = Math.random() * Math.PI * 2;
  };

  // Наклон за указателем
  const tilt = { x: 0, y: 0, tx: 0, ty: 0 };
  let fx = 0;
  let fy = 0;
  let cw = 0;
  let ch = 0;
  let seeded = false;

  function layout() {
    const r = canvas.getBoundingClientRect();
    const f = focus.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || f.width < 2) return;
    cw = r.width;
    ch = r.height;
    renderer.setSize(cw, ch, false);
    fx = f.left + f.width / 2 - r.left;
    fy = f.top + f.height / 2 - r.top;
    const ppu = Math.min(f.width, f.height) / SCENE;
    const hWorld = ch / ppu;
    camera.fov = (2 * Math.atan(hWorld / (2 * CAM_Z)) * 180) / Math.PI;
    camera.aspect = cw / ch;
    camera.setViewOffset(cw, ch, cw / 2 - fx, ch / 2 - fy, cw, ch);
    camera.updateProjectionMatrix();
    view.l = -fx / ppu;
    view.r = (cw - fx) / ppu;
    view.t = fy / ppu;
    view.b = -(ch - fy) / ppu;
    if (!seeded) for (let i = 0; i < N; i++) seedSpark(i, true);
    seeded = true;
    draw();
  }

  let t = 2.2;
  function update(dt: number) {
    t += dt;
    const k = 1 - Math.exp(-dt * 3);
    tilt.x += (tilt.tx - tilt.x) * k;
    tilt.y += (tilt.ty - tilt.y) * k;
    root.rotation.x = tilt.x + Math.sin(t * 0.21) * 0.04;
    root.rotation.y = tilt.y + Math.sin(t * 0.17) * 0.09;
    logo.position.y = Math.sin(t * 0.8) * 0.05;
    glow.material.opacity = 0.42 + Math.sin(t * 0.9) * 0.08;

    for (const d of orbits) {
      const a = d.phase + t * d.speed;
      d.star.position.set(Math.cos(a) * d.r, Math.sin(a) * d.r, 0);
      d.star.lookAt(camPos);
      d.star.rotateZ(t * 0.6);
      d.star.rotateY(Math.sin(t * 1.3 + d.phase) * 0.6);
    }
    for (const f of floaters) {
      f.m.rotation.y = t * f.spin;
      f.m.rotation.z = Math.sin(t * 0.4 + f.phase) * 0.35;
      f.m.position.y = f.y + Math.sin(t * 0.7 + f.phase) * f.bob;
    }
    for (let i = 0; i < N; i++) {
      sparkPos[i * 3 + 1] += sparkSpeed[i] * dt;
      sparkPos[i * 3] += Math.sin(t * 0.5 + sparkPhase[i]) * 0.02 * dt;
      if (sparkPos[i * 3 + 1] > view.t + 0.3) seedSpark(i, false);
      const b = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(t * (1.2 + sparkSpeed[i] * 6) + sparkPhase[i]), 3);
      sparkCol[i * 3] = sparkColor.r * b;
      sparkCol[i * 3 + 1] = sparkColor.g * b;
      sparkCol[i * 3 + 2] = sparkColor.b * b;
    }
    sparkGeo.attributes.position.needsUpdate = true;
    sparkGeo.attributes.color.needsUpdate = true;
  }

  let running = false;
  let raf = 0;
  let last = 0;
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    update(dt);
    renderer.render(scene, camera);
  }
  function draw() {
    if (running || !cw) return;
    update(0);
    renderer.render(scene, camera);
  }
  function setRunning(on: boolean) {
    if (on === running) return;
    running = on;
    if (on) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    } else {
      cancelAnimationFrame(raf);
    }
  }

  function setTheme(th: SceneTheme) {
    starMat.color.set(th.star);
    starMat.iridescence = th.irid;
    ringMat.color.set(th.ring);
    ringMat.iridescence = th.irid * 0.6;
    glowMat.color.set(th.tint);
    sparkColor.set(th.spark);
    const room = studio(th);
    const next = pmrem.fromScene(room, 0.035);
    disposeTree(room);
    env?.dispose();
    env = next;
    scene.environment = next.texture;
    draw();
  }

  function onPointer(e: PointerEvent) {
    if (!cw) return;
    const r = canvas.getBoundingClientRect();
    const nx = Math.max(-1, Math.min(1, (e.clientX - r.left - fx) / (r.width * 0.5)));
    const ny = Math.max(-1, Math.min(1, (e.clientY - r.top - fy) / (r.height * 0.6)));
    tilt.ty = nx * 0.32;
    tilt.tx = ny * 0.2;
  }
  function onLost(e: Event) {
    e.preventDefault();
    setRunning(false);
    o.onLost();
  }
  window.addEventListener('pointermove', onPointer, { passive: true });
  canvas.addEventListener('webglcontextlost', onLost);

  let disposed = false;
  new TextureLoader().load(o.logoUrl, (tex) => {
    if (disposed) return tex.dispose();
    tex.colorSpace = SRGBColorSpace;
    tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    logoMat.map = tex;
    logoMat.opacity = 1;
    logoMat.needsUpdate = true;
    draw();
    o.onReady();
  });

  setTheme(o.theme);
  layout();

  return {
    setTheme,
    setRunning,
    layout,
    dispose() {
      disposed = true;
      setRunning(false);
      window.removeEventListener('pointermove', onPointer);
      canvas.removeEventListener('webglcontextlost', onLost);
      disposeTree(scene);
      starGeo.dispose();
      env?.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
