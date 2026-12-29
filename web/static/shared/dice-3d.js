import * as THREE from "three";
import { RoundedBoxGeometry } from "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/environments/RoomEnvironment.js";
import * as CANNON from "https://cdn.jsdelivr.net/npm/cannon-es@0.20.0/dist/cannon-es.js";

const PIP_MAP = {
  1: [[0.5, 0.5]],
  2: [[0.26, 0.26], [0.74, 0.74]],
  3: [[0.26, 0.26], [0.5, 0.5], [0.74, 0.74]],
  4: [[0.26, 0.26], [0.74, 0.26], [0.26, 0.74], [0.74, 0.74]],
  5: [[0.26, 0.26], [0.74, 0.26], [0.5, 0.5], [0.26, 0.74], [0.74, 0.74]],
  6: [[0.26, 0.22], [0.74, 0.22], [0.26, 0.5], [0.74, 0.5], [0.26, 0.78], [0.74, 0.78]],
};

const COLOR_PRESETS = {
  white: { bg: "#faf3eb", pip: "#1c1004", pipOne: "#dc2626" },
  gold: { bg: "#eab308", pip: "#1c1004", pipOne: "#991b1b" },
  red: { bg: "#dc2626", pip: "#ffffff", pipOne: "#ffffff" },
  yellow: { bg: "#f59e0b", pip: "#1c1004", pipOne: "#1c1004" },
  green: { bg: "#059669", pip: "#ffffff", pipOne: "#ffffff" },
  blue: { bg: "#2563eb", pip: "#ffffff", pipOne: "#ffffff" },
  orange: { bg: "#ea580c", pip: "#ffffff", pipOne: "#ffffff" },
  purple: { bg: "#7c3aed", pip: "#ffffff", pipOne: "#ffffff" },
  dark: { bg: "#291c17", pip: "#faf3eb", pipOne: "#f59e0b" },
};

// Local face normals mapped to standard opposite-sum-7 die faces
const FACE_SPECS = [
  { val: 1, pos: [0, 1, 0], rot: [-Math.PI / 2, 0, 0] },  // +Y (top)
  { val: 6, pos: [0, -1, 0], rot: [Math.PI / 2, 0, 0] },  // -Y (bottom)
  { val: 2, pos: [0, 0, 1], rot: [0, 0, 0] },             // +Z (front)
  { val: 5, pos: [0, 0, -1], rot: [0, Math.PI, 0] },      // -Z (back)
  { val: 3, pos: [1, 0, 0], rot: [0, Math.PI / 2, 0] },   // +X (right)
  { val: 4, pos: [-1, 0, 0], rot: [0, -Math.PI / 2, 0] }, // -X (left)
];

const TARGET_QUAT = {
  1: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0)),
  6: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, 0, 0)),
  2: new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)),
  5: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)),
  3: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)),
  4: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -Math.PI / 2)),
};

function makeFeltTexture() {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");

  ctx.fillStyle = "#0b3b2e";
  ctx.fillRect(0, 0, size, size);

  // Subtle woven emerald felt grain
  for (let i = 0; i < 4500; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const bright = Math.random() > 0.5;
    ctx.fillStyle = bright ? "rgba(52, 211, 153, 0.045)" : "rgba(0, 0, 0, 0.09)";
    ctx.fillRect(x, y, 2, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePipOverlayTexture(val, preset) {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, size, size);

  const pips = PIP_MAP[val] || PIP_MAP[1];
  const r = val === 1 ? 30 : 23;
  for (const [nx, ny] of pips) {
    const x = nx * size;
    const y = ny * size;
    // Recessed shadow ring
    ctx.beginPath();
    ctx.arc(x, y + 3, r + 3, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.fill();

    // Glossy pip fill
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = val === 1 ? preset.pipOne : preset.pip;
    ctx.fill();

    // Tiny specular dot
    ctx.beginPath();
    ctx.arc(x - r * 0.28, y - r * 0.28, r * 0.22, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,0.28)";
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * Photorealistic Three.js + RoundedBoxGeometry + RoomEnvironment + cannon-es Physics Dice Tray.
 * Supports 1..10 dice (auto 2-row grid for >6 dice), per-die colors, real wall/die collisions,
 * and guaranteed exact face-up settle matching game logic.
 */
export function createDiceTray3D(containerEl, opts = {}) {
  if (!containerEl) return null;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  } catch (_) {
    return null;
  }

  const count = Math.max(1, Math.min(10, Number(opts.count) || 1));
  const rows = count > 6 ? 2 : 1;
  const cols = rows === 2 ? Math.ceil(count / 2) : count;

  const width = Math.max(180, containerEl.clientWidth || 320);
  const height = Math.max(110, containerEl.clientHeight || 160);

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  containerEl.innerHTML = "";
  renderer.domElement.style.display = "block";
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  containerEl.appendChild(renderer.domElement);

  const scene = new THREE.Scene();

  // Studio reflections via RoomEnvironment
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 40);
  const camDist = count === 1 ? 4.4 : rows === 2 ? 7.9 : cols <= 3 ? 5.6 : cols <= 5 ? 7.2 : 8.2;
  camera.position.set(0, camDist * (rows === 2 ? 0.96 : 0.92), camDist * (rows === 2 ? 0.54 : 0.56));
  camera.lookAt(0, 0.12, 0);

  scene.add(new THREE.HemisphereLight(0xfff5db, 0x0b3b2e, 0.72));

  const keyLight = new THREE.DirectionalLight(0xfff3d1, 1.35);
  keyLight.position.set(3.5, 9.0, 4.2);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(512, 512);
  keyLight.shadow.radius = 3;
  const s = 6.5;
  keyLight.shadow.camera.left = -s;
  keyLight.shadow.camera.right = s;
  keyLight.shadow.camera.top = s;
  keyLight.shadow.camera.bottom = -s;
  scene.add(keyLight);

  const traySpanX = count === 1 ? 3.2 : Math.max(4.8, cols * 1.48);
  const traySpanZ = rows === 2 ? 4.2 : count === 1 ? 2.6 : 3.2;

  const feltMat = new THREE.MeshStandardMaterial({
    map: makeFeltTexture(),
    roughness: 0.92,
    metalness: 0.04,
    envMapIntensity: 0.35,
  });
  const feltMesh = new THREE.Mesh(new THREE.BoxGeometry(traySpanX, 0.26, traySpanZ), feltMat);
  feltMesh.position.y = -0.13;
  feltMesh.receiveShadow = true;
  scene.add(feltMesh);

  const borderMat = new THREE.MeshStandardMaterial({
    color: 0xd4a017,
    roughness: 0.24,
    metalness: 0.92,
    envMapIntensity: 1.2,
  });
  const rt = 0.16;
  const rh = 0.34;
  for (const [rw, rh2, rd, x, y, z] of [
    [traySpanX + rt * 2, rh, rt, 0, 0.1, -traySpanZ / 2 - rt / 2],
    [traySpanX + rt * 2, rh, rt, 0, 0.1, traySpanZ / 2 + rt / 2],
    [rt, rh, traySpanZ, -traySpanX / 2 - rt / 2, 0.1, 0],
    [rt, rh, traySpanZ, traySpanX / 2 + rt / 2, 0.1, 0],
  ]) {
    const rail = new THREE.Mesh(new RoundedBoxGeometry(rw, rh2, rd, 2, 0.04), borderMat);
    rail.position.set(x, y, z);
    rail.receiveShadow = true;
    scene.add(rail);
  }

  // cannon-es Physics World
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -24, 0) });
  world.broadphase = new CANNON.SAPBroadphase(world);
  const physMat = new CANNON.Material("die");
  const floorMat = new CANNON.Material("felt");
  world.addContactMaterial(new CANNON.ContactMaterial(physMat, floorMat, { friction: 0.42, restitution: 0.38 }));
  world.addContactMaterial(new CANNON.ContactMaterial(physMat, physMat, { friction: 0.35, restitution: 0.45 }));

  const floorBody = new CANNON.Body({ mass: 0, material: floorMat });
  floorBody.addShape(new CANNON.Plane());
  floorBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  world.addBody(floorBody);

  // Invisible boundary walls matching tray rails
  const wallHalfX = traySpanX / 2 - 0.18;
  const wallHalfZ = traySpanZ / 2 - 0.18;
  const addWall = (nx, nz, px, pz) => {
    const wb = new CANNON.Body({ mass: 0, material: floorMat });
    wb.addShape(new CANNON.Plane());
    wb.position.set(px, 0, pz);
    const q = new CANNON.Quaternion();
    q.setFromVectors(new CANNON.Vec3(0, 0, 1), new CANNON.Vec3(nx, 0, nz));
    wb.quaternion.copy(q);
    world.addBody(wb);
  };
  addWall(0, 1, 0, -wallHalfZ);
  addWall(0, -1, 0, wallHalfZ);
  addWall(1, 0, -wallHalfX, 0);
  addWall(-1, 0, wallHalfX, 0);

  // Shared rounded die geometry & face decal geometry
  const dieSize = count === 1 ? 1.16 : rows === 2 ? 0.84 : cols <= 3 ? 0.98 : 0.88;
  const dieGeo = new RoundedBoxGeometry(dieSize, dieSize, dieSize, 4, dieSize * 0.14);
  const decalSize = dieSize * 0.78;
  const decalGeo = new THREE.PlaneGeometry(decalSize, decalSize);
  const half = dieSize / 2 + 0.002;
  const ringGeo = new THREE.RingGeometry(dieSize * 0.58, dieSize * 0.71, 28);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide });

  const bodyMatCache = new Map();
  const decalMatCache = new Map();

  function getBodyMat(themeKey) {
    const key = themeKey && COLOR_PRESETS[themeKey] ? themeKey : "white";
    if (bodyMatCache.has(key)) return bodyMatCache.get(key);
    const preset = COLOR_PRESETS[key];
    const mat = new THREE.MeshPhysicalMaterial({
      color: preset.bg,
      roughness: 0.22,
      metalness: 0.05,
      clearcoat: 0.92,
      clearcoatRoughness: 0.12,
      envMapIntensity: 0.95,
    });
    bodyMatCache.set(key, mat);
    return mat;
  }

  function getDecalMats(themeKey) {
    const key = themeKey && COLOR_PRESETS[themeKey] ? themeKey : "white";
    if (decalMatCache.has(key)) return decalMatCache.get(key);
    const preset = COLOR_PRESETS[key];
    const map = {};
    for (const fs of FACE_SPECS) {
      map[fs.val] = new THREE.MeshBasicMaterial({
        map: makePipOverlayTexture(fs.val, preset),
        transparent: true,
        depthWrite: false,
      });
    }
    decalMatCache.set(key, map);
    return map;
  }

  const spacingX = cols === 1 ? 0 : Math.min(1.36, (traySpanX - 1.2) / Math.max(1, cols - 1));
  const spacingZ = rows === 2 ? 1.5 : 0;
  const colors = Array.isArray(opts.colors) ? opts.colors : [];

  const diceSlots = [];
  for (let i = 0; i < count; i++) {
    const row = rows === 2 ? Math.floor(i / cols) : 0;
    const col = rows === 2 ? i % cols : i;
    const rowCount = rows === 2 && row === 1 ? count - cols : cols;
    const startX = -((rowCount - 1) * spacingX) / 2;
    const baseX = startX + col * spacingX;
    const baseZ = rows === 2 ? (row === 0 ? -spacingZ / 2 : spacingZ / 2) : 0;
    const baseY = dieSize / 2 + 0.01;

    const themeKey = colors[i] || opts.theme || "white";
    const group = new THREE.Group();
    const bodyMesh = new THREE.Mesh(dieGeo, getBodyMat(themeKey));
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    group.add(bodyMesh);

    const decals = getDecalMats(themeKey);
    for (const fs of FACE_SPECS) {
      const dm = new THREE.Mesh(decalGeo, decals[fs.val]);
      dm.position.set(fs.pos[0] * half, fs.pos[1] * half, fs.pos[2] * half);
      dm.rotation.set(fs.rot[0], fs.rot[1], fs.rot[2]);
      group.add(dm);
    }

    group.position.set(baseX, baseY, baseZ);
    scene.add(group);

    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(baseX, 0.016, baseZ);
    ring.visible = false;
    scene.add(ring);

    const pBody = new CANNON.Body({
      mass: 1,
      material: physMat,
      shape: new CANNON.Box(new CANNON.Vec3(dieSize / 2, dieSize / 2, dieSize / 2)),
      position: new CANNON.Vec3(baseX, baseY, baseZ),
      linearDamping: 0.25,
      angularDamping: 0.28,
    });
    world.addBody(pBody);

    diceSlots.push({
      mesh: group,
      ring,
      body: pBody,
      baseX,
      baseY,
      baseZ,
      value: 1,
      held: false,
      rolling: false,
      yaw: 0,
      settleStartPos: new THREE.Vector3(),
      settleStartQuat: new THREE.Quaternion(),
      settleTargetQuat: new THREE.Quaternion(),
    });
  }

  let rafId = null;
  let rollStartTime = 0;
  let lastFrameTime = 0;
  let physicsPhaseMs = 540;
  let settlePhaseMs = 280;
  let disposed = false;

  const tmpQuat = new THREE.Quaternion();
  const tmpEuler = new THREE.Euler();

  function renderOnce() {
    if (!disposed) renderer.render(scene, camera);
  }

  function snapSlot(slot, val, yaw = 0) {
    const q = TARGET_QUAT[val] || TARGET_QUAT[1];
    tmpEuler.set(0, yaw, 0);
    tmpQuat.setFromEuler(tmpEuler).multiply(q);
    slot.mesh.quaternion.copy(tmpQuat);
    slot.mesh.position.set(slot.baseX, slot.baseY + (slot.held ? 0.14 : 0), slot.baseZ);
    slot.body.position.set(slot.baseX, slot.baseY, slot.baseZ);
    slot.body.quaternion.set(tmpQuat.x, tmpQuat.y, tmpQuat.z, tmpQuat.w);
    slot.body.velocity.setZero();
    slot.body.angularVelocity.setZero();
    slot.ring.position.set(slot.baseX, 0.016, slot.baseZ);
    slot.ring.visible = slot.mesh.visible && slot.held;
  }

  function setValues(values, yawJitter = false) {
    for (let i = 0; i < diceSlots.length; i++) {
      const slot = diceSlots[i];
      const v = Math.min(6, Math.max(1, Number(values[i]) || 1));
      slot.value = v;
      slot.rolling = false;
      slot.mesh.visible = i < values.length;
      snapSlot(slot, v, yawJitter ? (Math.random() - 0.5) * 0.18 : 0);
    }
    renderOnce();
  }

  function setHeld(heldFlags = []) {
    for (let i = 0; i < diceSlots.length; i++) {
      const slot = diceSlots[i];
      slot.held = Boolean(heldFlags[i]);
      slot.ring.visible = slot.mesh.visible && slot.held;
      if (!slot.rolling) {
        slot.mesh.position.y = slot.baseY + (slot.held ? 0.14 : 0);
      }
    }
    renderOnce();
  }

  function tick(now) {
    if (disposed) return;
    const elapsed = now - rollStartTime;
    const dt = Math.min(0.05, Math.max(0.008, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    if (elapsed < physicsPhaseMs) {
      // Real cannon-es physics step: tumbling, wall bounce & die-to-die collisions
      world.step(1 / 60, dt, 3);
      for (const slot of diceSlots) {
        if (!slot.rolling || !slot.mesh.visible) continue;
        slot.mesh.position.set(slot.body.position.x, slot.body.position.y, slot.body.position.z);
        slot.mesh.quaternion.set(slot.body.quaternion.x, slot.body.quaternion.y, slot.body.quaternion.z, slot.body.quaternion.w);
      }
      renderOnce();
      rafId = requestAnimationFrame(tick);
      return;
    }

    // Smooth settle phase: lock exact target face cleanly onto felt slot
    const settleElapsed = elapsed - physicsPhaseMs;
    if (settleElapsed < settlePhaseMs) {
      const p = Math.min(1, settleElapsed / settlePhaseMs);
      const e = easeOutCubic(p);
      for (const slot of diceSlots) {
        if (!slot.rolling || !slot.mesh.visible) continue;
        if (!slot._settleCaptured) {
          slot._settleCaptured = true;
          slot.settleStartPos.copy(slot.mesh.position);
          slot.settleStartQuat.copy(slot.mesh.quaternion);
          const q = TARGET_QUAT[slot.value] || TARGET_QUAT[1];
          tmpEuler.set(0, slot.yaw, 0);
          slot.settleTargetQuat.setFromEuler(tmpEuler).multiply(q);
        }
        slot.mesh.position.lerpVectors(
          slot.settleStartPos,
          new THREE.Vector3(slot.baseX, slot.baseY, slot.baseZ),
          e
        );
        slot.mesh.quaternion.slerpQuaternions(slot.settleStartQuat, slot.settleTargetQuat, e);
      }
      renderOnce();
      rafId = requestAnimationFrame(tick);
      return;
    }

    // Finish roll
    for (const slot of diceSlots) {
      if (slot.rolling) {
        slot.rolling = false;
        slot._settleCaptured = false;
        snapSlot(slot, slot.value, slot.yaw);
      }
    }
    renderOnce();
    rafId = null;
  }

  function rollTo(values, rollOpts = {}) {
    const heldFlags = rollOpts.held || [];
    rollStartTime = performance.now();
    lastFrameTime = rollStartTime;

    for (let i = 0; i < diceSlots.length; i++) {
      const slot = diceSlots[i];
      const v = Math.min(6, Math.max(1, Number(values[i]) || 1));
      slot.value = v;
      slot.held = Boolean(heldFlags[i]);
      slot.mesh.visible = i < values.length;
      slot.ring.visible = slot.mesh.visible && slot.held;
      slot._settleCaptured = false;

      if (slot.held || !slot.mesh.visible) {
        slot.rolling = false;
        snapSlot(slot, v, 0);
        continue;
      }

      slot.rolling = true;
      slot.yaw = (Math.random() - 0.5) * 0.18;
      slot.body.type = CANNON.Body.DYNAMIC;
      slot.body.position.set(
        slot.baseX + (Math.random() - 0.5) * 0.35,
        slot.baseY + 1.1 + Math.random() * 0.65,
        slot.baseZ + (Math.random() - 0.5) * 0.35
      );
      slot.body.velocity.set(
        (Math.random() - 0.5) * 3.8,
        2.2 + Math.random() * 1.8,
        (Math.random() - 0.5) * 3.2
      );
      slot.body.angularVelocity.set(
        (Math.random() > 0.5 ? 1 : -1) * (10 + Math.random() * 10),
        (Math.random() - 0.5) * 10,
        (Math.random() > 0.5 ? 1 : -1) * (10 + Math.random() * 10)
      );
      slot.body.wakeUp();
    }

    if (!rafId) rafId = requestAnimationFrame(tick);
  }

  const ro = new ResizeObserver(() => {
    if (disposed) return;
    const w = Math.max(180, containerEl.clientWidth || 320);
    const h = Math.max(110, containerEl.clientHeight || 160);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    renderOnce();
  });
  ro.observe(containerEl);

  setValues(opts.values || Array.from({ length: count }, () => 1));

  return {
    rollTo,
    setValues,
    setHeld,
    dispose() {
      disposed = true;
      ro.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
      envTex.dispose();
      renderer.dispose();
    },
  };
}
