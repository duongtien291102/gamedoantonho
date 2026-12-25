import * as THREE from "three";

// Thứ tự 6 mặt chuẩn của Three.js BoxGeometry: [+X, -X, +Y, -Y, +Z, -Z]
// Tổng 2 mặt đối diện luôn bằng 7: (2,5), (1,6), (3,4)
const BOX_FACE_VALUES = [2, 5, 1, 6, 3, 4];

// Góc xoay (Euler order 'YXZ') để đưa mặt số tương ứng lên thẳng hướng +Y
const FACE_TOP_ROTATIONS = {
  1: { x: 0, z: 0 },
  2: { x: 0, z: Math.PI / 2 },
  3: { x: -Math.PI / 2, z: 0 },
  4: { x: Math.PI / 2, z: 0 },
  5: { x: 0, z: -Math.PI / 2 },
  6: { x: Math.PI, z: 0 },
};

const PIP_LAYOUTS = {
  1: [[0.5, 0.5]],
  2: [[0.28, 0.28], [0.72, 0.72]],
  3: [[0.28, 0.28], [0.5, 0.5], [0.72, 0.72]],
  4: [[0.28, 0.28], [0.72, 0.28], [0.28, 0.72], [0.72, 0.72]],
  5: [[0.28, 0.28], [0.72, 0.28], [0.5, 0.5], [0.28, 0.72], [0.72, 0.72]],
  6: [
    [0.28, 0.24], [0.72, 0.24],
    [0.28, 0.5], [0.72, 0.5],
    [0.28, 0.76], [0.72, 0.76],
  ],
};

function createFaceTexture(value) {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  // Nền trắng ngà + viền bo nhẹ
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, size - 16, size - 16);

  // Chấm đỏ cho mặt 1 và 4 theo phong cách xúc xắc truyền thống, còn lại màu đậm
  ctx.fillStyle = value === 1 || value === 4 ? "#dc2626" : "#0f172a";
  const radius = value === 1 ? 28 : 22;

  for (const [nx, ny] of PIP_LAYOUTS[value]) {
    ctx.beginPath();
    ctx.arc(nx * size, ny * size, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

let cachedMaterials = null;

function getDiceMaterials() {
  if (!cachedMaterials) {
    cachedMaterials = BOX_FACE_VALUES.map(
      (val) =>
        new THREE.MeshStandardMaterial({
          map: createFaceTexture(val),
          roughness: 0.3,
          metalness: 0.05,
        })
    );
  }
  return cachedMaterials;
}

export function createDieMesh(size = 1.05) {
  const geo = new THREE.BoxGeometry(size, size, size);
  const mesh = new THREE.Mesh(geo, getDiceMaterials());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.rotation.order = "YXZ";
  return mesh;
}

export function targetQuaternionForValue(value, yaw = 0) {
  const rot = FACE_TOP_ROTATIONS[value] || FACE_TOP_ROTATIONS[1];
  const euler = new THREE.Euler(rot.x, yaw, rot.z, "YXZ");
  return new THREE.Quaternion().setFromEuler(euler);
}
