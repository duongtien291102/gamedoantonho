import * as THREE from "three";
import { createStage } from "/shared/three-stage.js";
import { createDieMesh, targetQuaternionForValue } from "./dice-mesh.js";

const DIE_SIZE = 1.05;
const REST_Y = DIE_SIZE / 2;
const BASE_POSITIONS = [
  new THREE.Vector3(-1.55, REST_Y, 0.15),
  new THREE.Vector3(0, REST_Y, -0.35),
  new THREE.Vector3(1.55, REST_Y, 0.2),
];

function easeOutBounce(t) {
  const n1 = 7.5625;
  const d1 = 2.75;
  if (t < 1 / d1) return n1 * t * t;
  if (t < 2 / d1) {
    t -= 1.5 / d1;
    return n1 * t * t + 0.75;
  }
  if (t < 2.5 / d1) {
    t -= 2.25 / d1;
    return n1 * t * t + 0.9375;
  }
  t -= 2.625 / d1;
  return n1 * t * t + 0.984375;
}

export function createDiceStage(container) {
  const stage = createStage(container, {
    cameraPos: [0, 5.4, 5.8],
    lookAt: [0, 0.3, 0],
  });

  const dice = BASE_POSITIONS.map((pos, idx) => {
    const mesh = createDieMesh(DIE_SIZE);
    mesh.position.copy(pos);
    mesh.quaternion.copy(targetQuaternionForValue(idx + 1, (idx - 1) * 0.25));
    stage.scene.add(mesh);
    return {
      mesh,
      startQuat: new THREE.Quaternion(),
      targetQuat: mesh.quaternion.clone(),
      spinVel: new THREE.Vector3(9, 11, 8),
      restPos: pos.clone(),
    };
  });

  let mode = "idle"; // idle | spinning | landing
  let landStartMs = 0;
  const landDurationMs = 750;
  let resolveLanding = null;

  const finishLanding = () => {
    if (mode !== "landing") return;
    dice.forEach((d) => {
      d.mesh.position.y = REST_Y;
      d.mesh.quaternion.copy(d.targetQuat);
    });
    mode = "idle";
    if (resolveLanding) {
      const done = resolveLanding;
      resolveLanding = null;
      done();
    }
  };

  stage.setOnTick((dt, elapsed) => {
    if (mode === "idle") {
      // Nhịp thở nhẹ khi chờ cược
      dice.forEach((d, idx) => {
        d.mesh.position.y = REST_Y + Math.sin(elapsed * 2 + idx) * 0.03;
      });
      return;
    }

    if (mode === "spinning") {
      dice.forEach((d, idx) => {
        d.mesh.position.y = REST_Y + 1.45 + Math.sin(elapsed * 14 + idx * 1.4) * 0.25;
        d.mesh.rotation.x += d.spinVel.x * dt;
        d.mesh.rotation.y += d.spinVel.y * dt;
        d.mesh.rotation.z += d.spinVel.z * dt;
      });
      return;
    }

    if (mode === "landing") {
      const t = Math.min((performance.now() - landStartMs) / landDurationMs, 1);
      const bounce = easeOutBounce(t);
      const rotEase = 1 - Math.pow(1 - t, 3);

      dice.forEach((d) => {
        d.mesh.position.y = REST_Y + (1 - bounce) * 1.6;
        d.mesh.quaternion.copy(d.startQuat).slerp(d.targetQuat, rotEase);
      });

      if (t >= 1) {
        finishLanding();
      }
    }
  });

  return {
    startSpin() {
      mode = "spinning";
      dice.forEach((d) => {
        d.spinVel.set(8 + Math.random() * 6, 9 + Math.random() * 6, 7 + Math.random() * 6);
      });
    },

    stopSpin() {
      mode = "idle";
      resolveLanding = null;
      dice.forEach((d) => {
        d.mesh.position.y = REST_Y;
        d.mesh.quaternion.copy(d.targetQuat);
      });
    },

    landOn(values) {
      return new Promise((resolve) => {
        mode = "landing";
        landStartMs = performance.now();
        resolveLanding = resolve;

        dice.forEach((d, idx) => {
          d.startQuat.copy(d.mesh.quaternion);
          const randomYaw = (Math.random() - 0.5) * 0.65;
          d.targetQuat.copy(targetQuaternionForValue(values[idx], randomYaw));
        });

        setTimeout(finishLanding, landDurationMs + 150);
      });
    },

    dispose() {
      stage.dispose();
    },
  };
}
