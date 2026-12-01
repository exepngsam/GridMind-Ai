import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { isWebGLAvailable } from '@/lib/webgl';

export type LithoShapeName = 'pavilion' | 'dome' | 'column';

const PALETTE_HEX = ['#d9b892', '#c47a52', '#e8cfae', '#a86848', '#f4ece2', '#c99a6e'];

const PARTICLE_VERT = /* glsl */ `
  uniform float uOpacity;
  uniform float uProgress;
  uniform float uIntro;
  uniform float uTime;
  uniform vec2 uCursor;
  uniform vec3 uColorA;
  uniform vec3 uColorD;

  attribute vec3 position2;
  attribute vec3 position3;
  attribute float opacity;
  attribute float scale;

  varying float vOpacity;
  varying float vScale;
  varying vec3 vPos;
  varying vec3 vColor;
  varying float vVawe;

  void main() {
    float progress = uProgress * 1.999;
    float f = fract(progress);

    vec3 posA = mix(position, position2, step(1.0, progress));
    vec3 posB = mix(position2, position3, step(1.0, progress));
    vec3 mixed = mix(posA, posB, smoothstep(0.01, 0.99, f));

    float vawe = sin(smoothstep(0.1, 0.95, f) * 3.14159265);
    vawe = vawe * vawe * vawe;

    vec3 pos = mixed * (1.0 + vawe * 5.0);
    vec4 world = modelMatrix * vec4(pos, 1.0);
    world.xyz += normalize(normal) * vawe * 6.0 * scale;

    float sf = scale * 2.0 - 1.0;
    float off = scale * 10.0;
    float intensity = (0.05 + vawe * 0.2) * sf;
    world.x += sin(uTime * scale + off) * intensity;
    world.y += cos(uTime * scale + off) * intensity;

    vec2 diff = world.xy - uCursor;
    float near = 1.0 - smoothstep(0.0, 4.0, length(diff));
    world.xyz += normalize(vec3(diff, 1.0)) * near * (0.5 + vawe);

    vec4 mvPosition = viewMatrix * world;
    gl_Position = projectionMatrix * mvPosition;

    float size = clamp(6.0 * scale, 2.0, 6.0);
    gl_PointSize = 1.45 * (size + (sin(uTime * 5.0 + off) * 0.5 + 0.5) * 1.9 * sf - 1.5 * vawe * sf) + near * 12.0;

    vOpacity = opacity;
    vScale = scale;
    vPos = world.xyz;
    vColor = color;
    vVawe = vawe;
  }
`;

const PARTICLE_FRAG = /* glsl */ `
  uniform float uOpacity;
  uniform float uIntro;
  uniform float uTime;
  uniform vec3 uColorA;
  uniform vec3 uColorD;

  varying float vOpacity;
  varying float vScale;
  varying vec3 vPos;
  varying vec3 vColor;
  varying float vVawe;

  vec4 permute(vec4 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
  vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

  float noise3D(vec3 p) {
    vec3 a = floor(p);
    vec3 d = p - a;
    d = d * d * (3.0 - 2.0 * d);
    vec4 b = a.xxyy + vec4(0.0, 1.0, 0.0, 1.0);
    vec4 k1 = permute(b.xyxy);
    vec4 k2 = permute(k1.xyxy + b.zzww);
    vec4 c = k2 + a.zzzz;
    vec4 k3 = permute(c);
    vec4 k4 = permute(c + 1.0);
    vec4 o1 = fract(k3 * (1.0 / 41.0));
    vec4 o2 = fract(k4 * (1.0 / 41.0));
    vec4 o3 = o2 * d.z + o1 * (1.0 - d.z);
    vec2 o4 = o3.yw * d.x + o3.xz * (1.0 - d.x);
    return o4.y * d.y + o4.x * (1.0 - d.y);
  }

  void main() {
    float strength = smoothstep(0.7, 0.8, 1.0 - 2.0 * distance(gl_PointCoord, vec2(0.5)));
    if (strength <= 0.01) discard;

    float pct = noise3D((vPos + uTime * 0.5) * 0.5) * 2.0 - 0.5;
    vec3 color = mix(uColorD, uColorA, pct);
    vec3 rgb = strength * color;

    float a = vScale * vOpacity * uIntro;
    a *= (1.0 - smoothstep(1.0, -3.0, vPos.z) * 0.8) * (1.0 - vVawe * 0.3);
    a *= uOpacity;

    gl_FragColor = vec4(rgb, a);
  }
`;

const GRAIN_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uSize: { value: 300 },
    uDpr: { value: 1 },
    uIntro: { value: 0 },
    uTime: { value: 0 },
    uBg: { value: new THREE.Color('#120f0b') },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uSize;
    uniform float uDpr;
    uniform float uIntro;
    uniform float uTime;
    uniform vec3 uBg;
    varying vec2 vUv;

    float random(vec2 st) {
      return fract(sin(dot(st.xy, vec2(12.9898, 78.233))) * 43758.5453123);
    }

    void main() {
      vec4 sceneCol = texture2D(tDiffuse, vUv);
      vec2 res = uResolution;
      vec2 st = gl_FragCoord.xy / max(res, vec2(1.0));
      st.y *= res.y / max(res.x, 1.0);

      vec2 ipos = floor(st * uSize);
      float dprSq = max(1.0, uDpr * uDpr);
      float dotMask = (1.0 - smoothstep(0.1, 0.3, length(ipos + 0.5 - st * uSize))) / dprSq;
      dotMask *= random(ipos * max(0.01, fract(uTime * 0.13) + 1.0));

      float tcp = max(sceneCol.r, sceneCol.g);
      vec2 center = vec2(0.5, 0.5 * (res.y / max(res.x, 1.0)));
      float vignette = max(0.0, 1.0 - length(center - st) * 1.15);

      vec3 darkGrain = uBg + vec3(dotMask * 0.15 * vignette * uIntro);
      vec3 outCol = mix(uBg + sceneCol.rgb, darkGrain, 1.0 - smoothstep(0.0, 0.2, tcp));

      gl_FragColor = vec4(outCol, 1.0);
    }
  `,
};

/** Procedural fallback sandstone architectural renders matching the #d9d9d9 neutral ground + warm sandstone condition */
function drawProceduralArchitecturalCanvas(shape: LithoShapeName): HTMLCanvasElement {
  const w = shape === 'column' ? 760 : 1200;
  const h = shape === 'column' ? 1100 : 800;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#d9d9d9';
  ctx.fillRect(0, 0, w, h);

  const sandGrad = ctx.createLinearGradient(0, 0, w, h);
  sandGrad.addColorStop(0, '#e8cfae');
  sandGrad.addColorStop(0.55, '#d4a678');
  sandGrad.addColorStop(1, '#b86d48');

  ctx.fillStyle = sandGrad;
  ctx.strokeStyle = '#c47a52';

  if (shape === 'pavilion') {
    // 3/4 modernist EV solar pavilion: overhanging cantilevered slab, 8 square columns, 2-step plinth
    // Upper roof slab (warm lit sandstone)
    ctx.beginPath();
    ctx.moveTo(140, 250);
    ctx.lineTo(1060, 210);
    ctx.lineTo(1110, 275);
    ctx.lineTo(190, 315);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#be784f';
    ctx.fillRect(190, 295, 890, 24);

    // 2x4 slim square columns (front & back row)
    const backCols = [270, 500, 730, 960];
    const frontCols = [240, 480, 720, 960];
    backCols.forEach((x) => {
      ctx.fillStyle = '#b97b56';
      ctx.fillRect(x + 25, 310, 24, 240);
    });
    frontCols.forEach((x) => {
      ctx.fillStyle = '#e2be96';
      ctx.fillRect(x, 315, 28, 255);
      // subtle charging core monolith highlight inside bay
      ctx.fillStyle = '#c9885d';
      ctx.fillRect(x + 64, 420, 18, 145);
    });

    // Two-step sandstone plinth
    ctx.fillStyle = '#d9b58b';
    ctx.fillRect(160, 560, 880, 34);
    ctx.fillStyle = '#c07e56';
    ctx.fillRect(120, 594, 960, 42);
  } else if (shape === 'dome') {
    // Open ribbed dome (~20 curved sandstone ribs between top oculus ring and base ring)
    const cx = w / 2;
    const cy = h * 0.72;
    const rx = 410;
    const ry = 360;

    // Base ring
    ctx.lineWidth = 22;
    ctx.strokeStyle = '#d7b086';
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, 76, 0, 0, Math.PI * 2);
    ctx.stroke();

    // 20 curved dome ribs
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      const x1 = cx + Math.cos(a) * rx;
      const y1 = cy + Math.sin(a) * 76;
      const x2 = cx + Math.cos(a) * 95;
      const y2 = cy - ry + 26 + Math.sin(a) * 22;
      ctx.lineWidth = Math.sin(a) > 0 ? 11 : 6;
      ctx.strokeStyle = Math.sin(a) > 0 ? '#e3c098' : '#b5724c';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(cx + Math.cos(a) * (rx * 0.92), cy - ry * 0.78, x2, y2);
      ctx.stroke();
    }

    // Oculus ring
    ctx.lineWidth = 18;
    ctx.strokeStyle = '#ebd2b1';
    ctx.beginPath();
    ctx.ellipse(cx, cy - ry + 26, 95, 22, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // Upright sandstone Ionic column: dual volutes, egg-and-dart capital, fluted shaft, dual-torus plinth
    const cx = w / 2;
    // Abacus & Volutes
    ctx.fillStyle = '#e5c49d';
    ctx.fillRect(cx - 175, 110, 350, 34);
    ctx.fillStyle = '#cf9668';
    ctx.fillRect(cx - 140, 144, 280, 56);
    // Left & right scroll volutes
    [cx - 145, cx + 145].forEach((vx) => {
      ctx.beginPath();
      ctx.arc(vx, 178, 62, 0, Math.PI * 2);
      ctx.fillStyle = '#e6c6a0';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(vx, 178, 34, 0, Math.PI * 2);
      ctx.fillStyle = '#b9714b';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(vx, 178, 16, 0, Math.PI * 2);
      ctx.fillStyle = '#e8cfae';
      ctx.fill();
    });

    // Fluted tapered shaft
    ctx.fillStyle = '#d7ab7f';
    ctx.beginPath();
    ctx.moveTo(cx - 88, 200);
    ctx.lineTo(cx + 88, 200);
    ctx.lineTo(cx + 104, 880);
    ctx.lineTo(cx - 104, 880);
    ctx.closePath();
    ctx.fill();

    // Vertical flutes for strong vertical rim/edge weights
    for (let f = -3; f <= 3; f++) {
      ctx.fillStyle = f % 2 === 0 ? '#ebcfae' : '#b76f49';
      ctx.fillRect(cx + f * 24 - 6, 212, 12, 656);
    }

    // Two-torus base & square plinth
    ctx.fillStyle = '#e2be94';
    ctx.fillRect(cx - 135, 880, 270, 34);
    ctx.fillStyle = '#c9885d';
    ctx.fillRect(cx - 155, 914, 310, 36);
    ctx.fillStyle = '#d8b084';
    ctx.fillRect(cx - 175, 950, 350, 52);
  }

  return c;
}

function sampleCanvasToPositions(
  sourceCanvas: HTMLCanvasElement,
  shape: LithoShapeName,
  count: number
): Float32Array {
  const W = sourceCanvas.width;
  const H = sourceCanvas.height;
  const ctx = sourceCanvas.getContext('2d', { willReadFrequently: true })!;
  const data = ctx.getImageData(0, 0, W, H).data;

  const total = W * H;
  const lum = new Float32Array(total);
  const isObj = new Uint8Array(total);

  let minX = W;
  let maxX = 0;
  let minY = H;
  let maxY = 0;

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      const o = idx * 4;
      const r = data[o];
      const g = data[o + 1];
      const b = data[o + 2];
      lum[idx] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      if (r - b > 20 && r > 80) {
        isObj[idx] = 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) {
    minX = 0;
    maxX = W - 1;
    minY = 0;
    maxY = H - 1;
  }

  // Separable box blur on luminance
  const R = Math.max(2, Math.round(W / 400));
  const tmpBlur = new Float32Array(total);
  const bl = new Float32Array(total);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let sum = 0;
      let cnt = 0;
      for (let k = -R; k <= R; k++) {
        const xx = Math.min(W - 1, Math.max(0, x + k));
        sum += lum[y * W + xx];
        cnt++;
      }
      tmpBlur[y * W + x] = sum / cnt;
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let sum = 0;
      let cnt = 0;
      for (let k = -R; k <= R; k++) {
        const yy = Math.min(H - 1, Math.max(0, y + k));
        sum += tmpBlur[yy * W + x];
        cnt++;
      }
      bl[y * W + x] = sum / cnt;
    }
  }

  const weights = new Float32Array(total);
  let cdfSum = 0;

  for (let y = R; y < H - R; y++) {
    for (let x = R; x < W - R; x++) {
      const idx = y * W + x;
      if (!isObj[idx]) continue;
      const l = bl[idx];
      const edge =
        Math.abs(bl[idx - R] - bl[idx + R]) + Math.abs(bl[idx - R * W] - bl[idx + R * W]);
      const rim =
        isObj[idx - 1] === 0 || isObj[idx + 1] === 0 || isObj[idx - W] === 0 || isObj[idx + W] === 0
          ? 1
          : 0;
      const w = 0.06 + l * l * l * 0.5 + Math.min(edge * 30, 4) + rim * 3.5;
      weights[idx] = w;
      cdfSum += w;
    }
  }

  const out = new Float32Array(count * 3);
  if (cdfSum <= 0) return out;

  // Compact active CDF indices for fast binary search
  const activeIndices: number[] = [];
  const cdf: number[] = [];
  let running = 0;
  for (let i = 0; i < total; i++) {
    if (weights[i] > 0) {
      running += weights[i];
      activeIndices.push(i);
      cdf.push(running);
    }
  }

  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const s = shape === 'pavilion' ? 13 / spanX : shape === 'dome' ? 12 / spanX : 10.5 / spanY;

  for (let p = 0; p < count; p++) {
    const target = Math.random() * running;
    let lo = 0;
    let hi = cdf.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cdf[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    const idx = activeIndices[lo];
    const px = (idx % W) + (Math.random() - 0.5);
    const py = Math.floor(idx / W) + (Math.random() - 0.5);
    const o = p * 3;
    out[o] = (px - cx) * s;
    out[o + 1] = -(py - cy) * s;
    out[o + 2] = (lum[idx] - 0.55) * 0.5 + (Math.random() - 0.5) * 0.18;
  }

  return out;
}

async function loadShapePositions(shape: LithoShapeName, count: number): Promise<Float32Array> {
  // Yield a single animation frame between heavy canvas samples so mobile touch/paint stays smooth
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  const canvas = drawProceduralArchitecturalCanvas(shape);
  return sampleCanvasToPositions(canvas, shape, count);
}

export interface LithoController {
  progressUniform: { value: number };
  introUniform: { value: number };
  camera: THREE.PerspectiveCamera;
  cloud: THREE.Points;
  dust: THREE.Points;
  setCursorTargetSize: (size: number, glowScale: number) => void;
}

interface LithoParticleCanvasProps {
  reducedMotion: boolean;
  onProgress: (pct: number) => void;
  onControllerReady: (ctrl: LithoController) => void;
  onFallback?: () => void;
}

export function LithoParticleCanvas({
  reducedMotion,
  onProgress,
  onControllerReady,
  onFallback,
}: LithoParticleCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const progressCbRef = useRef(onProgress);
  const readyCbRef = useRef(onControllerReady);
  const fallbackCbRef = useRef(onFallback);
  progressCbRef.current = onProgress;
  readyCbRef.current = onControllerReady;
  fallbackCbRef.current = onFallback;

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !isWebGLAvailable()) {
      progressCbRef.current(100);
      fallbackCbRef.current?.();
      return;
    }

    let disposed = false;
    let raf = 0;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: window.devicePixelRatio < 2,
        powerPreference: 'default',
      });
    } catch {
      progressCbRef.current(100);
      fallbackCbRef.current?.();
      return;
    }

    const getDpr = () =>
      window.innerWidth <= 768
        ? Math.min(window.devicePixelRatio || 1, 1.5)
        : Math.min(window.devicePixelRatio || 1, 2);
    const getGrainSize = (w: number) =>
      w < 540 ? 40 : w < 768 ? 80 : w < 1020 ? 120 : w < 1400 ? 200 : 300;

    renderer.setPixelRatio(getDpr());
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor('#120f0b', 1);
    renderer.domElement.style.position = 'fixed';
    renderer.domElement.style.top = '0';
    renderer.domElement.style.left = '0';
    renderer.domElement.style.zIndex = '0';
    renderer.domElement.style.pointerEvents = 'none';
    host.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      fallbackCbRef.current?.();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      60,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.1,
      200
    );
    camera.position.set(0, 0, reducedMotion ? 12 : 60);

    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const grainPass = new ShaderPass(GRAIN_SHADER);
    grainPass.uniforms.uResolution.value.set(
      window.innerWidth * getDpr(),
      window.innerHeight * getDpr()
    );
    grainPass.uniforms.uDpr.value = getDpr();
    grainPass.uniforms.uSize.value = getGrainSize(window.innerWidth);
    grainPass.uniforms.uIntro.value = reducedMotion ? 1 : 0;
    composer.addPass(grainPass);

    const sharedUniforms = {
      uOpacity: { value: window.innerWidth <= 768 ? 0.5 : 1.0 },
      uProgress: { value: 0 },
      uIntro: { value: reducedMotion ? 1 : 0 },
      uTime: { value: 0 },
      uCursor: { value: new THREE.Vector2(-20, -20) },
      uColorA: { value: new THREE.Color('#d9b892') },
      uColorD: { value: new THREE.Color('#c47a52') },
    };

    const isMobile = window.innerWidth <= 768;
    const count = isMobile ? 16000 : 60000;

    // Placeholder geometry initialized immediately; populated asynchronously as shapes sample
    const geom = new THREE.BufferGeometry();
    const zeroPos = new Float32Array(count * 3);
    const pos2 = new Float32Array(count * 3);
    const pos3 = new Float32Array(count * 3);
    const normals = new Float32Array(count * 3);
    const opacities = new Float32Array(count);
    const scales = new Float32Array(count);
    const colors = new Float32Array(count * 3);
    const paletteColors = PALETTE_HEX.map((h) => new THREE.Color(h));

    for (let i = 0; i < count; i++) {
      let nx = Math.random() * 2 - 1;
      let ny = Math.random() * 2 - 1;
      let nz = Math.random() * 2 - 1;
      const invLen = 1 / Math.max(0.0001, Math.hypot(nx, ny, nz));
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;
      const o = i * 3;
      normals[o] = nx;
      normals[o + 1] = ny;
      normals[o + 2] = nz;
      opacities[i] = 1;
      scales[i] = Math.random();
      const c = paletteColors[i % paletteColors.length];
      colors[o] = c.r;
      colors[o + 1] = c.g;
      colors[o + 2] = c.b;
    }

    geom.setAttribute('position', new THREE.BufferAttribute(zeroPos, 3));
    geom.setAttribute('position2', new THREE.BufferAttribute(pos2, 3));
    geom.setAttribute('position3', new THREE.BufferAttribute(pos3, 3));
    geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geom.setAttribute('opacity', new THREE.BufferAttribute(opacities, 1));
    geom.setAttribute('scale', new THREE.BufferAttribute(scales, 1));
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        ...sharedUniforms,
      },
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      transparent: true,
    });

    const cloud = new THREE.Points(geom, mat);
    const updateCloudScale = () => {
      const aspect = window.innerWidth / Math.max(1, window.innerHeight);
      const s = Math.min(1, aspect / 1.25, window.innerHeight / 720);
      cloud.scale.setScalar(s);
    };
    updateCloudScale();
    cloud.position.set(0, isMobile ? 1.225 : 2.45, 0);
    scene.add(cloud);

    // Background dust (700 desktop, 280 mobile/tablet for 60fps mobile GPU headroom)
    const dustCount = isMobile ? 280 : 700;
    const dustGeom = new THREE.BufferGeometry();
    const dustPos = new Float32Array(dustCount * 3);
    const dustPos2 = new Float32Array(dustCount * 3);
    const dustPos3 = new Float32Array(dustCount * 3);
    const dustNorm = new Float32Array(dustCount * 3);
    const dustOp = new Float32Array(dustCount);
    const dustSc = new Float32Array(dustCount);
    const dustCol = new Float32Array(dustCount * 3);

    for (let i = 0; i < dustCount; i++) {
      const o = i * 3;
      dustPos[o] = (Math.random() - 0.5) * 20;
      dustPos[o + 1] = (Math.random() - 0.5) * 20;
      dustPos[o + 2] = (Math.random() - 0.5) * 20;
      dustPos2[o] = dustPos[o];
      dustPos2[o + 1] = dustPos[o + 1];
      dustPos2[o + 2] = dustPos[o + 2];
      dustPos3[o] = dustPos[o];
      dustPos3[o + 1] = dustPos[o + 1];
      dustPos3[o + 2] = dustPos[o + 2];
      dustNorm[o] = Math.random() * 2 - 1;
      dustNorm[o + 1] = Math.random() * 2 - 1;
      dustNorm[o + 2] = Math.random() * 2 - 1;
      dustOp[i] = 1;
      dustSc[i] = Math.random() * 2;
      const c = paletteColors[i % paletteColors.length];
      dustCol[o] = c.r;
      dustCol[o + 1] = c.g;
      dustCol[o + 2] = c.b;
    }

    dustGeom.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    dustGeom.setAttribute('position2', new THREE.BufferAttribute(dustPos2, 3));
    dustGeom.setAttribute('position3', new THREE.BufferAttribute(dustPos3, 3));
    dustGeom.setAttribute('normal', new THREE.BufferAttribute(dustNorm, 3));
    dustGeom.setAttribute('opacity', new THREE.BufferAttribute(dustOp, 1));
    dustGeom.setAttribute('scale', new THREE.BufferAttribute(dustSc, 1));
    dustGeom.setAttribute('color', new THREE.BufferAttribute(dustCol, 3));

    const dustMat = new THREE.ShaderMaterial({
      uniforms: {
        ...sharedUniforms,
        uProgress: { value: 0 },
      },
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      transparent: true,
    });
    const dust = new THREE.Points(dustGeom, dustMat);
    scene.add(dust);

    // Raycast plane at z=1 + cursor glow sprite (desktop)
    const rayPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(200, 200),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    rayPlane.position.z = 1;
    scene.add(rayPlane);

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2(-0.85, -0.45);
    let glowSprite: THREE.Sprite | null = null;
    let glowTex: THREE.CanvasTexture | null = null;
    let targetGlowScale = 1;
    let currentGlowScale = 1;

    if (!isMobile) {
      const sc = document.createElement('canvas');
      sc.width = 256;
      sc.height = 256;
      const sctx = sc.getContext('2d')!;
      const grad = sctx.createRadialGradient(128, 128, 0, 128, 128, 128);
      grad.addColorStop(0, 'rgba(244,236,226,0.95)');
      grad.addColorStop(0.45, 'rgba(217,184,146,0.45)');
      grad.addColorStop(1, 'rgba(217,184,146,0)');
      sctx.fillStyle = grad;
      sctx.fillRect(0, 0, 256, 256);
      glowTex = new THREE.CanvasTexture(sc);
      const sMat = new THREE.SpriteMaterial({
        map: glowTex,
        opacity: 0.15,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      glowSprite = new THREE.Sprite(sMat);
      glowSprite.position.set(0, 0, 1);
      scene.add(glowSprite);
    }

    const onMouseMove = (e: MouseEvent) => {
      pointerNdc.x = (2 * e.clientX) / Math.max(1, window.innerWidth) - 1;
      pointerNdc.y = -(2 * e.clientY) / Math.max(1, window.innerHeight) + 1;
    };
    window.addEventListener('mousemove', onMouseMove, { passive: true });

    const onResize = () => {
      const dpr = getDpr();
      camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(dpr);
      renderer.setSize(window.innerWidth, window.innerHeight);
      composer.setSize(window.innerWidth, window.innerHeight);
      grainPass.uniforms.uResolution.value.set(window.innerWidth * dpr, window.innerHeight * dpr);
      grainPass.uniforms.uDpr.value = dpr;
      grainPass.uniforms.uSize.value = getGrainSize(window.innerWidth);
      sharedUniforms.uOpacity.value = window.innerWidth <= 768 ? 0.5 : 1.0;
      updateCloudScale();
    };
    window.addEventListener('resize', onResize);

    // Load and sample all 3 shapes concurrently (50 -> 75 -> 100%)
    const initShapes = async () => {
      const f1 = loadShapePositions('pavilion', count);
      const f2 = loadShapePositions('dome', count);
      const f3 = loadShapePositions('column', count);

      const p1 = await f1;
      if (disposed) return;
      // Fisher-Yates shuffle position ONLY so morph bursts pair organically
      for (let n = count - 1; n >= 1; n--) {
        const idx = Math.floor(Math.random() * n);
        const a = n * 3;
        const b = idx * 3;
        const tx = p1[a];
        const ty = p1[a + 1];
        const tz = p1[a + 2];
        p1[a] = p1[b];
        p1[a + 1] = p1[b + 1];
        p1[a + 2] = p1[b + 2];
        p1[b] = tx;
        p1[b + 1] = ty;
        p1[b + 2] = tz;
      }
      (geom.attributes.position as THREE.BufferAttribute).array.set(p1);
      geom.attributes.position.needsUpdate = true;
      progressCbRef.current(50);

      const p2 = await f2;
      if (disposed) return;
      (geom.attributes.position2 as THREE.BufferAttribute).array.set(p2);
      geom.attributes.position2.needsUpdate = true;
      progressCbRef.current(75);

      const p3 = await f3;
      if (disposed) return;
      (geom.attributes.position3 as THREE.BufferAttribute).array.set(p3);
      geom.attributes.position3.needsUpdate = true;
      progressCbRef.current(100);

      readyCbRef.current({
        progressUniform: sharedUniforms.uProgress,
        introUniform: grainPass.uniforms.uIntro as { value: number },
        camera,
        cloud,
        dust,
        setCursorTargetSize: (_size: number, glowScale: number) => {
          targetGlowScale = glowScale;
        },
      });
    };

    // Keep grain and particle uIntro synced in render loop
    let prevTime = performance.now();
    const tick = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, (now - prevTime) / 1000);
      prevTime = now;
      const t = now * 0.001;

      sharedUniforms.uTime.value = t;
      sharedUniforms.uIntro.value = grainPass.uniforms.uIntro.value;
      grainPass.uniforms.uTime.value = t;

      // Camera mouse drift
      if (!reducedMotion) {
        const targetCamX = pointerNdc.x * 4;
        const targetCamY = pointerNdc.y * 4;
        camera.position.x += (targetCamX - camera.position.x) * Math.min(1, dt * 4);
        camera.position.y += (targetCamY - camera.position.y) * Math.min(1, dt * 4);
        cloud.rotation.y = Math.sin(t * 0.5) * 0.15;
        cloud.rotation.z = Math.sin(-t * 0.5) * 0.15;
      }
      camera.lookAt(0, 0, 0);

      // Raycast cursor hit onto z=1 plane
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObject(rayPlane, false);
      if (hits.length > 0) {
        const pt = hits[0].point;
        const k4 = Math.min(1, dt * 4);
        sharedUniforms.uCursor.value.x += (pt.x - sharedUniforms.uCursor.value.x) * k4;
        sharedUniforms.uCursor.value.y += (pt.y - sharedUniforms.uCursor.value.y) * k4;

        if (glowSprite) {
          currentGlowScale += (targetGlowScale - currentGlowScale) * Math.min(1, dt * 10);
          glowSprite.scale.setScalar(currentGlowScale * 4.5);
          const k6 = Math.min(1, dt * 6);
          glowSprite.position.x += (pt.x - glowSprite.position.x) * k6;
          glowSprite.position.y += (pt.y - glowSprite.position.y) * k6;
        }
      }

      composer.render();
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    void initShapes();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      geom.dispose();
      mat.dispose();
      dustGeom.dispose();
      dustMat.dispose();
      rayPlane.geometry.dispose();
      (rayPlane.material as THREE.Material).dispose();
      glowTex?.dispose();
      if (glowSprite) glowSprite.material.dispose();
      composer.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, [reducedMotion]);

  return <div ref={hostRef} className="fixed inset-0 pointer-events-none z-0" aria-hidden="true" />;
}
