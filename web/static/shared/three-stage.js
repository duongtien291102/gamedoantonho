import * as THREE from "three";

/**
 * Tạo sân khấu Three.js dùng chung (Scene, Camera, Renderer, Lights, Floor, ResizeObserver).
 * Mọi game 3D sau này đều có thể tái sử dụng hàm này mà không lặp code boilerplate.
 */
export function createStage(container, options = {}) {
  const {
    background = 0x0b1220,
    cameraPos = [0, 5.2, 6.2],
    lookAt = [0, 0.2, 0],
    fov = 42,
  } = options;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(background);

  const width = container.clientWidth || 600;
  const height = container.clientHeight || 280;

  const camera = new THREE.PerspectiveCamera(fov, width / height, 0.1, 100);
  camera.position.set(...cameraPos);
  camera.lookAt(...lookAt);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.innerHTML = "";
  container.appendChild(renderer.domElement);

  // Ánh sáng chuẩn studio cho bàn chơi mini-game
  const ambient = new THREE.AmbientLight(0xffffff, 0.75);
  scene.add(ambient);

  const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.45);
  keyLight.position.set(4, 9, 5);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 25;
  keyLight.shadow.camera.left = -6;
  keyLight.shadow.camera.right = 6;
  keyLight.shadow.camera.top = 6;
  keyLight.shadow.camera.bottom = -6;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.45);
  rimLight.position.set(-5, 4, -4);
  scene.add(rimLight);

  // Mặt bàn nỉ xanh ngọc lục bảo nhận bóng
  const tableGeo = new THREE.CylinderGeometry(4.6, 4.8, 0.3, 48);
  const tableMat = new THREE.MeshStandardMaterial({
    color: 0x0b3b2e,
    roughness: 0.85,
    metalness: 0.08,
  });
  const table = new THREE.Mesh(tableGeo, tableMat);
  table.position.y = -0.15;
  table.receiveShadow = true;
  scene.add(table);

  // Viền vàng đồng tạo chiều sâu VIP
  const ringGeo = new THREE.TorusGeometry(4.62, 0.09, 12, 64);
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    roughness: 0.3,
    metalness: 0.72,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.02;
  scene.add(ring);

  const resize = () => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);

  const clock = new THREE.Clock();
  let rafId = 0;
  let onTick = null;

  const animate = () => {
    rafId = requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    if (onTick) onTick(dt, clock.elapsedTime);
    renderer.render(scene, camera);
  };
  animate();

  return {
    scene,
    camera,
    renderer,
    setOnTick(fn) {
      onTick = fn;
    },
    dispose() {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.dispose();
    },
  };
}
