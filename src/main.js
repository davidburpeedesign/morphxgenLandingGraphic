import * as THREE from 'three';

// ── Scene ───────────────────────────────────────────────────────────────────
const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 200);
camera.position.set(0, 0, 40);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(0x000810);
document.body.appendChild(renderer.domElement);

// ── Particle data ────────────────────────────────────────────────────────────
const COUNT = 8000;

const aBase  = new Float32Array(COUNT * 3); // resting positions
const aDrift = new Float32Array(COUNT * 3); // drift amplitudes
const aFreq  = new Float32Array(COUNT * 3); // oscillation frequencies
const aPhase = new Float32Array(COUNT * 3); // per-axis phases
const aColor = new Float32Array(COUNT * 3); // RGB colors
const aSize  = new Float32Array(COUNT);     // point sizes

for (let i = 0; i < COUNT; i++) {
  const i3 = i * 3;

  // Distribute on a squished ellipsoid so the cloud looks wider than tall
  const theta = Math.random() * Math.PI * 2;
  const phi   = Math.acos(2 * Math.random() - 1);
  const r     = 5 + Math.pow(Math.random(), 0.4) * 20;

  aBase[i3]     = r * Math.sin(phi) * Math.cos(theta) * 1.4;
  aBase[i3 + 1] = r * Math.sin(phi) * Math.sin(theta) * 0.75;
  aBase[i3 + 2] = r * Math.cos(phi);

  // Small, independent oscillation per axis
  aDrift[i3]     = 0.5 + Math.random() * 1.8;
  aDrift[i3 + 1] = 0.3 + Math.random() * 1.3;
  aDrift[i3 + 2] = 0.5 + Math.random() * 1.8;

  aFreq[i3]     = 0.07 + Math.random() * 0.22;
  aFreq[i3 + 1] = 0.05 + Math.random() * 0.18;
  aFreq[i3 + 2] = 0.07 + Math.random() * 0.22;

  aPhase[i3]     = Math.random() * Math.PI * 2;
  aPhase[i3 + 1] = Math.random() * Math.PI * 2;
  aPhase[i3 + 2] = Math.random() * Math.PI * 2;

  // Color palette: indigo → electric cyan → violet → white
  const t = Math.random();
  if (t < 0.35) {
    // Deep indigo / blue
    aColor[i3]     = 0.12 + Math.random() * 0.28;
    aColor[i3 + 1] = 0.10 + Math.random() * 0.30;
    aColor[i3 + 2] = 0.88 + Math.random() * 0.12;
  } else if (t < 0.65) {
    // Electric cyan
    aColor[i3]     = 0.00 + Math.random() * 0.15;
    aColor[i3 + 1] = 0.75 + Math.random() * 0.25;
    aColor[i3 + 2] = 1.00;
  } else if (t < 0.84) {
    // Violet / magenta
    aColor[i3]     = 0.55 + Math.random() * 0.35;
    aColor[i3 + 1] = 0.00 + Math.random() * 0.18;
    aColor[i3 + 2] = 0.80 + Math.random() * 0.20;
  } else {
    // Hot white / overexposed core
    aColor[i3]     = 0.90 + Math.random() * 0.10;
    aColor[i3 + 1] = 0.94 + Math.random() * 0.06;
    aColor[i3 + 2] = 1.00;
  }

  aSize[i] = 0.4 + Math.random() * 2.2;
}

// ── Geometry ─────────────────────────────────────────────────────────────────
const geo = new THREE.BufferGeometry();
// Three.js needs a `position` attribute for internal bookkeeping;
// actual vertex positions are computed in the vertex shader from aBase + animation.
geo.setAttribute('position', new THREE.BufferAttribute(aBase.slice(), 3));
geo.setAttribute('aBase',    new THREE.BufferAttribute(aBase,  3));
geo.setAttribute('aDrift',   new THREE.BufferAttribute(aDrift, 3));
geo.setAttribute('aFreq',    new THREE.BufferAttribute(aFreq,  3));
geo.setAttribute('aPhase',   new THREE.BufferAttribute(aPhase, 3));
geo.setAttribute('aColor',   new THREE.BufferAttribute(aColor, 3));
geo.setAttribute('aSize',    new THREE.BufferAttribute(aSize,  1));

// ── Shader material ──────────────────────────────────────────────────────────
const vertexShader = /* glsl */`
  attribute vec3 aBase;
  attribute vec3 aDrift;
  attribute vec3 aFreq;
  attribute vec3 aPhase;
  attribute vec3 aColor;
  attribute float aSize;

  uniform float uTime;

  varying vec3 vColor;
  varying float vFade;

  void main() {
    vColor = aColor;

    // GPU-side animation: each axis drifts independently
    vec3 pos = aBase;
    pos.x += aDrift.x * sin(uTime * aFreq.x + aPhase.x);
    pos.y += aDrift.y * sin(uTime * aFreq.y + aPhase.y);
    pos.z += aDrift.z * cos(uTime * aFreq.z + aPhase.z);

    // Fade out particles at the outer edge of the cloud
    vFade = 1.0 - smoothstep(18.0, 30.0, length(pos));

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_PointSize = aSize * (300.0 / -mvPos.z);
    gl_Position  = projectionMatrix * mvPos;
  }
`;

const fragmentShader = /* glsl */`
  varying vec3 vColor;
  varying float vFade;

  void main() {
    // Soft circular point
    vec2 uv = gl_PointCoord - 0.5;
    float d  = length(uv) * 2.0;
    if (d > 1.0) discard;
    float alpha = pow(1.0 - smoothstep(0.0, 1.0, d), 1.8);
    gl_FragColor = vec4(vColor, alpha * vFade * 0.88);
  }
`;

const mat = new THREE.ShaderMaterial({
  uniforms:       { uTime: { value: 0 } },
  vertexShader,
  fragmentShader,
  transparent:    true,
  blending:       THREE.AdditiveBlending,
  depthWrite:     false,
});

const points = new THREE.Points(geo, mat);
points.frustumCulled = false; // animated positions live outside the bounding sphere
scene.add(points);

// ── Mouse parallax ───────────────────────────────────────────────────────────
const mouse = { x: 0, y: 0, tx: 0, ty: 0 };

window.addEventListener('mousemove', e => {
  mouse.tx = (e.clientX / window.innerWidth  - 0.5) * 2;
  mouse.ty = (e.clientY / window.innerHeight - 0.5) * 2; // positive = down
});

// ── Animation loop ───────────────────────────────────────────────────────────
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const t = clock.getElapsedTime();

  // Smooth mouse lag
  mouse.x += (mouse.tx - mouse.x) * 0.045;
  mouse.y += (mouse.ty - mouse.y) * 0.045;

  // Camera follows cursor (parallax)
  camera.position.x += (mouse.x * 8  - camera.position.x) * 0.03;
  camera.position.y += (-mouse.y * 4 - camera.position.y) * 0.03;
  camera.lookAt(0, 0, 0);

  // Time uniform drives GPU animation
  mat.uniforms.uTime.value = t;

  // Particle cloud: slow base rotation + mouse tilt
  points.rotation.y = t * 0.04  + mouse.x * 0.25;
  points.rotation.x = mouse.y  * 0.12;

  renderer.render(scene, camera);
}

animate();

// ── Resize ───────────────────────────────────────────────────────────────────
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
