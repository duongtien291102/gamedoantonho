import * as THREE from "three";
import { RoundedBoxGeometry } from "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/environments/RoomEnvironment.js";

function makeCardTexture(label = "A", suit = "♠", color = "#1c1004") {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 360;
  const ctx = c.getContext("2d");

  ctx.fillStyle = "#fcf7eb";
  ctx.fillRect(0, 0, c.width, c.height);

  ctx.strokeStyle = "#cbb794";
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, c.width - 20, c.height - 20);

  ctx.fillStyle = color;
  ctx.font = "bold 46px monospace";
  ctx.textAlign = "left";
  ctx.fillText(label, 28, 62);
  ctx.font = "40px serif";
  ctx.fillText(suit, 30, 104);

  ctx.font = "116px serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(suit, c.width / 2, c.height / 2);

  ctx.save();
  ctx.translate(c.width, c.height);
  ctx.rotate(Math.PI);
  ctx.font = "bold 46px monospace";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(label, 28, 62);
  ctx.font = "40px serif";
  ctx.fillText(suit, 30, 104);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeCardBackTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 360;
  const ctx = c.getContext("2d");

  ctx.fillStyle = "#0b3b2e";
  ctx.fillRect(0, 0, c.width, c.height);

  ctx.strokeStyle = "#eab308";
  ctx.lineWidth = 12;
  ctx.strokeRect(16, 16, c.width - 32, c.height - 32);

  ctx.strokeStyle = "rgba(234,179,8,0.45)";
  ctx.lineWidth = 4;
  ctx.strokeRect(30, 30, c.width - 60, c.height - 60);

  ctx.fillStyle = "#eab308";
  ctx.beginPath();
  ctx.moveTo(128, 128);
  ctx.lineTo(142, 166);
  ctx.lineTo(180, 180);
  ctx.lineTo(142, 194);
  ctx.lineTo(128, 232);
  ctx.lineTo(114, 194);
  ctx.lineTo(76, 180);
  ctx.lineTo(114, 166);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeDominoFaceTexture(a = 6, b = 6) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, c.width, c.height);

  ctx.fillStyle = "#9f8459";
  ctx.fillRect(28, 252, c.width - 56, 8);

  const PIP = {
    0: [],
    1: [[0.5, 0.5]],
    2: [[0.28, 0.28], [0.72, 0.72]],
    3: [[0.28, 0.28], [0.5, 0.5], [0.72, 0.72]],
    4: [[0.28, 0.28], [0.72, 0.28], [0.28, 0.72], [0.72, 0.72]],
    5: [[0.28, 0.28], [0.72, 0.28], [0.5, 0.5], [0.28, 0.72], [0.72, 0.72]],
    6: [[0.28, 0.24], [0.72, 0.24], [0.28, 0.5], [0.72, 0.5], [0.28, 0.76], [0.72, 0.76]],
  };
  const COLORS = { 0: "#64748b", 1: "#dc2626", 2: "#059669", 3: "#d97706", 4: "#2563eb", 5: "#7c3aed", 6: "#1c1004" };

  const drawHalf = (val, yOffset) => {
    ctx.fillStyle = COLORS[val] || "#1c1004";
    const r = val === 1 ? 26 : 19;
    for (const [nx, ny] of PIP[val] || []) {
      ctx.beginPath();
      ctx.arc(nx * 256, yOffset + ny * 244, r, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  drawHalf(a, 6);
  drawHalf(b, 262);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Upgraded Three.js 3D showcase using RoundedBoxGeometry + RoomEnvironment reflections.
 */
export function mountTabletop3DShowcase(containerEl, opts = {}) {
  if (!containerEl) return null;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch (_) {
    return null;
  }

  const width = Math.max(120, containerEl.clientWidth || 160);
  const height = Math.max(90, containerEl.clientHeight || 110);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  containerEl.innerHTML = "";
  renderer.domElement.style.display = "block";
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  containerEl.appendChild(renderer.domElement);

  const scene = new THREE.Scene();

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 20);
  camera.position.set(0, 0.25, 4.1);

  scene.add(new THREE.HemisphereLight(0xfff5db, 0x0b3b2e, 0.85));
  const dir = new THREE.DirectionalLight(0xffe9a8, 1.3);
  dir.position.set(3, 5, 4);
  scene.add(dir);

  const mode = opts.mode || "card";
  const group = new THREE.Group();

  if (mode === "domino") {
    const ivoryMat = new THREE.MeshPhysicalMaterial({
      color: 0xfbf6ea,
      roughness: 0.2,
      metalness: 0.04,
      clearcoat: 0.95,
      clearcoatRoughness: 0.1,
    });
    const body = new THREE.Mesh(new RoundedBoxGeometry(1.02, 2.02, 0.24, 4, 0.07), ivoryMat);
    group.add(body);

    const pipDecal = new THREE.Mesh(
      new THREE.PlaneGeometry(0.92, 1.88),
      new THREE.MeshBasicMaterial({ map: makeDominoFaceTexture(opts.a ?? 6, opts.b ?? 6), transparent: true })
    );
    pipDecal.position.z = 0.123;
    group.add(pipDecal);
  } else {
    const goldEdgeMat = new THREE.MeshStandardMaterial({
      color: 0xd4a017,
      roughness: 0.24,
      metalness: 0.9,
    });
    const body = new THREE.Mesh(new RoundedBoxGeometry(1.38, 1.94, 0.06, 3, 0.025), goldEdgeMat);
    group.add(body);

    const front = new THREE.Mesh(
      new THREE.PlaneGeometry(1.32, 1.88),
      new THREE.MeshStandardMaterial({
        map: makeCardTexture(opts.label || "A", opts.suit || "♠", opts.color || "#1c1004"),
        roughness: 0.22,
        metalness: 0.08,
      })
    );
    front.position.z = 0.032;
    group.add(front);

    const back = new THREE.Mesh(
      new THREE.PlaneGeometry(1.32, 1.88),
      new THREE.MeshStandardMaterial({
        map: makeCardBackTexture(),
        roughness: 0.28,
        metalness: 0.15,
      })
    );
    back.position.z = -0.032;
    back.rotation.y = Math.PI;
    group.add(back);
  }
  scene.add(group);

  let disposed = false;
  let rafId = null;
  function animate(t) {
    if (disposed) return;
    group.rotation.y = Math.sin(t * 0.00095) * 0.58;
    group.rotation.x = Math.cos(t * 0.00072) * 0.14;
    group.position.y = Math.sin(t * 0.002) * 0.065;
    renderer.render(scene, camera);
    rafId = requestAnimationFrame(animate);
  }
  rafId = requestAnimationFrame(animate);

  const ro = new ResizeObserver(() => {
    if (disposed) return;
    const w = Math.max(120, containerEl.clientWidth || 160);
    const h = Math.max(90, containerEl.clientHeight || 110);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  });
  ro.observe(containerEl);

  return {
    dispose() {
      disposed = true;
      ro.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
      envTex.dispose();
      renderer.dispose();
    },
  };
}
