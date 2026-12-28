import { memo, useLayoutEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { BUG_COLORS, addInstanceAttributes, createBugGeometry, createBugMaterial } from './bug';
import { mistTexture, reportTexture } from './textures';

// Scroll-driven story, everything procedural:
//   p 0.00–0.12  infested house, bugs swarming (click them to squash)
//   p 0.12–0.30  technician walks in
//   p 0.30–0.74  technician circles the house spraying; bugs in the mist die
//   p 0.74–0.86  stragglers die, shield rises, house turns clean
//   p 0.86–1.00  the locked service report flies out
// `p` comes from the page scroll; scrolling back up reverses everything.

const TAU = Math.PI * 2;
const R_TECH = 5.6;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;

const START = new THREE.Vector3(-17, 0, 10);
const CIRCLE_START = new THREE.Vector3(-R_TECH, 0, 0);
const FRONT = new THREE.Vector3(-4.4, 0, 5.8);
const FINAL_YAW = 0.38; // facing the final camera

function techPose(p, out) {
  if (p < 0.12) {
    out.pos.copy(START);
    out.yaw = Math.atan2(CIRCLE_START.x - START.x, CIRCLE_START.z - START.z);
    out.spraying = false;
    out.alpha = Math.PI;
  } else if (p < 0.3) {
    out.pos.lerpVectors(START, CIRCLE_START, (p - 0.12) / 0.18);
    out.yaw = Math.atan2(CIRCLE_START.x - START.x, CIRCLE_START.z - START.z);
    out.spraying = false;
    out.alpha = Math.PI;
  } else if (p < 0.74) {
    const s = (p - 0.3) / 0.44;
    const a = Math.PI + TAU * s;
    out.alpha = a;
    out.pos.set(R_TECH * Math.cos(a), 0, R_TECH * Math.sin(a));
    out.yaw = Math.atan2(-Math.sin(a), Math.cos(a));
    out.spraying = s > 0.01 && s < 0.99;
  } else {
    const s = smooth(0.74, 0.85, p);
    out.pos.lerpVectors(CIRCLE_START, FRONT, s);
    const travel = Math.atan2(FRONT.x - CIRCLE_START.x, FRONT.z - CIRCLE_START.z);
    out.yaw = lerp(travel, FINAL_YAW, smooth(0.8, 0.86, p));
    out.spraying = false;
    out.alpha = Math.PI * 3;
  }
  return out;
}

function orbitCam(alpha) {
  const a = alpha - 0.55;
  return {
    pos: new THREE.Vector3(13.5 * Math.cos(a), 6.8, 13.5 * Math.sin(a)),
    look: new THREE.Vector3(R_TECH * 0.45 * Math.cos(alpha), 1.1, R_TECH * 0.45 * Math.sin(alpha)),
  };
}

// Hero framing keeps the house right of centre so the headline sits over open ground.
const K0 = { pos: new THREE.Vector3(-4.2, 6.2, 15.5), look: new THREE.Vector3(-4.2, 1.3, 0) };
const K1 = { pos: new THREE.Vector3(-6, 5, 14.5), look: new THREE.Vector3(-4.5, 1, 2) };
const K4 = { pos: new THREE.Vector3(7.5, 4.6, 14), look: new THREE.Vector3(0, 1.8, 1) };
const K5 = { pos: new THREE.Vector3(-1.2, 3.2, 14), look: new THREE.Vector3(-1.8, 2.0, 5.5) };

function camPose(p, out) {
  const mix = (A, B, t) => {
    out.pos.lerpVectors(A.pos, B.pos, t);
    out.look.lerpVectors(A.look, B.look, t);
  };
  if (p < 0.12) mix(K0, K1, smooth(0, 0.12, p));
  else if (p < 0.3) mix(K1, orbitCam(Math.PI), smooth(0.12, 0.3, p));
  else if (p < 0.74) {
    const o = orbitCam(Math.PI + TAU * ((p - 0.3) / 0.44));
    out.pos.copy(o.pos);
    out.look.copy(o.look);
  } else if (p < 0.86) mix(orbitCam(Math.PI * 3), K4, smooth(0.74, 0.86, p));
  else mix(K4, K5, smooth(0.86, 0.97, p));
  return out;
}

// ---------------------------------------------------------------------------

function Director({ world, progressRef }) {
  const { camera, scene, pointer } = useThree();
  const pose = useMemo(() => ({ pos: new THREE.Vector3(), look: new THREE.Vector3() }), []);
  const look = useRef(new THREE.Vector3(0, 1.3, 0));
  const colors = useMemo(() => ({ bad: new THREE.Color('#1a0a08'), good: new THREE.Color('#06090c'), cur: new THREE.Color() }), []);

  useLayoutEffect(() => {
    scene.fog = new THREE.Fog('#1a0a08', 16, 46);
    scene.background = new THREE.Color('#1a0a08');
  }, [scene]);

  useFrame((state, dt) => {
    const d = Math.min(dt, 0.05);
    // Smooth the scroll so fast flicks still animate.
    world.p += (progressRef.current - world.p) * (1 - Math.exp(-d * 5));
    const p = world.p;
    world.clean = smooth(0.74, 0.88, p);
    world.t = state.clock.elapsedTime;

    camPose(p, pose);
    const hero = 1 - smooth(0.04, 0.14, p);
    pose.pos.x += pointer.x * 1.2 * hero + Math.sin(world.t * 0.15) * 0.8 * hero;
    pose.pos.y += pointer.y * 0.6 * hero;
    const k = 1 - Math.exp(-d * 3.5);
    camera.position.lerp(pose.pos, k);
    look.current.lerp(pose.look, k);
    camera.lookAt(look.current);

    colors.cur.copy(colors.bad).lerp(colors.good, world.clean);
    scene.background.copy(colors.cur);
    scene.fog.color.copy(colors.cur);
  });
  return null;
}

function Ground({ world }) {
  const ring = useRef();
  const c = useMemo(() => ({ bad: new THREE.Color('#ff5436'), good: new THREE.Color('#22d68f') }), []);
  useFrame(() => {
    ring.current.material.color.copy(c.bad).lerp(c.good, world.clean);
    ring.current.material.opacity = 0.35 + 0.25 * Math.sin(world.t * (world.clean > 0.5 ? 1.5 : 6));
  });
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <circleGeometry args={[60, 64]} />
        <meshStandardMaterial color="#0c1014" roughness={0.95} />
      </mesh>
      <gridHelper args={[80, 80, '#1d2a33', '#121a21']} position-y={0.005} />
      <mesh ref={ring} rotation-x={-Math.PI / 2} position-y={0.01}>
        <ringGeometry args={[4.4, 4.62, 96]} />
        <meshBasicMaterial transparent blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}

function House({ world }) {
  // One shared material, so every window glows in sync.
  const windowMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#111', emissive: '#ff3b1f', toneMapped: false }), []);
  const c = useMemo(() => ({ bad: new THREE.Color('#ff3b1f'), good: new THREE.Color('#ffd27a') }), []);
  useFrame(() => {
    const infest = 1 - world.clean;
    const flicker = infest * (0.55 + 0.45 * Math.sin(world.t * 13) * Math.sin(world.t * 7.3));
    windowMat.emissive.copy(c.bad).lerp(c.good, world.clean);
    windowMat.emissiveIntensity = 1.2 + flicker * 1.5 + world.clean * 0.6;
  });
  const wall = '#c9d2cf';
  const windows = [
    [-1.15, 1.25, 1.71], [1.15, 1.25, 1.71], [-1.15, 1.25, -1.71], [1.15, 1.25, -1.71],
  ];
  return (
    <group>
      <mesh position={[0, 1.1, 0]} castShadow receiveShadow>
        <boxGeometry args={[4, 2.2, 3.4]} />
        <meshStandardMaterial color={wall} roughness={0.85} />
      </mesh>
      <mesh position={[0, 3.0, 0]} rotation-y={Math.PI / 4} scale={[1, 1, 0.86]} castShadow>
        <coneGeometry args={[3.25, 1.6, 4]} />
        <meshStandardMaterial color="#3b2a24" roughness={0.7} />
      </mesh>
      <mesh position={[1.1, 3.3, -0.5]} castShadow>
        <boxGeometry args={[0.45, 1.2, 0.45]} />
        <meshStandardMaterial color="#5a4a44" />
      </mesh>
      <mesh position={[0, 0.7, 1.72]}>
        <boxGeometry args={[0.8, 1.4, 0.06]} />
        <meshStandardMaterial color="#2a1d18" />
      </mesh>
      {windows.map(([x, y, z]) => (
        <mesh key={`${x}${z}`} position={[x, y, z]} material={windowMat}>
          <boxGeometry args={[0.8, 0.7, 0.04]} />
        </mesh>
      ))}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 2.01, 1.25, 0]} rotation-y={Math.PI / 2} material={windowMat}>
          <boxGeometry args={[0.9, 0.7, 0.04]} />
        </mesh>
      ))}
    </group>
  );
}

function Shield({ world }) {
  // Material built by hand (not JSX props) so the uniform objects we mutate
  // are exactly the ones the renderer uploads.
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uRise: { value: 0 }, uTime: { value: 0 }, uFade: { value: 0 } },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        vertexShader: SHIELD_VERT,
        fragmentShader: SHIELD_FRAG,
      }),
    [],
  );
  useFrame(() => {
    material.uniforms.uRise.value = smooth(0.76, 0.88, world.p);
    material.uniforms.uFade.value = smooth(0.76, 0.8, world.p);
    material.uniforms.uTime.value = world.t;
  });
  return (
    <mesh position-y={0.02} material={material}>
      <sphereGeometry args={[4.55, 64, 32, 0, TAU, 0, Math.PI / 2]} />
    </mesh>
  );
}

const SHIELD_VERT = `
          varying vec3 vPos; varying vec3 vN; varying vec3 vV;
          void main() {
            vPos = position;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vN = normalize(normalMatrix * normal);
            vV = normalize(-mv.xyz);
            gl_Position = projectionMatrix * mv;
          }`;

const SHIELD_FRAG = `
          uniform float uRise; uniform float uTime; uniform float uFade;
          varying vec3 vPos; varying vec3 vN; varying vec3 vV;
          void main() {
            float h = vPos.y / 4.55;
            if (h > uRise) discard;
            float fres = pow(1.0 - abs(dot(vN, vV)), 2.4);
            float lat = smoothstep(0.93, 1.0, fract(h * 9.0 - uTime * 0.35));
            float lon = smoothstep(0.965, 1.0, fract(atan(vPos.z, vPos.x) / 6.2831 * 40.0));
            float edge = (1.0 - smoothstep(0.0, 0.08, abs(h - uRise))) * step(uRise, 0.999);
            vec3 col = mix(vec3(0.13, 0.84, 0.56), vec3(0.77, 0.95, 0.36), h);
            float a = clamp((fres * 0.9 + lat * 0.3 + lon * 0.22 + edge * 1.4) * uFade, 0.0, 1.0);
            gl_FragColor = vec4(col, a);
          }`;

function Technician({ world }) {
  const group = useRef();
  const legL = useRef();
  const legR = useRef();
  const armL = useRef();
  const armR = useRef();
  const nozzle = useRef();
  const pose = useMemo(() => ({ pos: new THREE.Vector3(), yaw: 0, spraying: false, alpha: Math.PI }), []);
  const last = useRef(new THREE.Vector3().copy(START));
  const stride = useRef(0);
  const hose = useMemo(
    () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 1.12, -0.34), new THREE.Vector3(0.18, 0.95, -0.2), new THREE.Vector3(0.36, 1.0, 0.1), new THREE.Vector3(0.38, 1.12, 0.32),
    ]), 20, 0.025, 6),
    [],
  );

  useFrame(() => {
    const p = world.p;
    techPose(p, pose);
    const g = group.current;
    g.visible = p > 0.1;
    g.position.copy(pose.pos);
    g.rotation.y = pose.yaw;

    // Legs move with distance travelled, so he stops when the scroll stops.
    stride.current += last.current.distanceTo(pose.pos) * 3.2;
    last.current.copy(pose.pos);
    const swing = Math.sin(stride.current) * 0.55;
    legL.current.rotation.x = swing;
    legR.current.rotation.x = -swing;
    armL.current.rotation.x = -swing * 0.6 + 0.1;
    g.position.y = Math.abs(Math.cos(stride.current)) * 0.05;

    // Aim the wand toward the house and slightly ahead while spraying.
    let aimYaw = pose.yaw;
    if (pose.spraying) {
      const inward = Math.atan2(-Math.cos(pose.alpha), -Math.sin(pose.alpha));
      const d = Math.atan2(Math.sin(inward - pose.yaw), Math.cos(inward - pose.yaw));
      aimYaw = pose.yaw + d * 0.65 + Math.sin(world.t * 3) * 0.12;
    }
    armR.current.rotation.y = Math.atan2(Math.sin(aimYaw - pose.yaw), Math.cos(aimYaw - pose.yaw));

    const tech = world.tech;
    tech.spraying = pose.spraying;
    tech.aimYaw = aimYaw;
    nozzle.current.getWorldPosition(tech.nozzle);
    tech.zone.set(tech.nozzle.x + Math.sin(aimYaw) * 1.9, 0, tech.nozzle.z + Math.cos(aimYaw) * 1.9);
  });

  const coverall = '#12573f';
  return (
    <group ref={group} visible={false}>
      {[[-0.13, legL], [0.13, legR]].map(([x, ref]) => (
        <group key={x} ref={ref} position={[x, 0.95, 0]}>
          <mesh position={[0, -0.42, 0]} castShadow>
            <capsuleGeometry args={[0.1, 0.62, 4, 10]} />
            <meshStandardMaterial color="#0e3a2b" roughness={0.8} />
          </mesh>
          <mesh position={[0, -0.88, 0.06]} castShadow>
            <boxGeometry args={[0.2, 0.12, 0.34]} />
            <meshStandardMaterial color="#141414" />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 1.36, 0]} castShadow>
        <capsuleGeometry args={[0.27, 0.46, 6, 14]} />
        <meshStandardMaterial color={coverall} roughness={0.75} />
      </mesh>
      {[1.48, 1.22].map((y) => (
        <mesh key={y} position={[0, y, 0]}>
          <cylinderGeometry args={[0.278, 0.278, 0.055, 20, 1, true]} />
          <meshStandardMaterial color="#c4f25c" emissive="#c4f25c" emissiveIntensity={0.6} side={THREE.DoubleSide} />
        </mesh>
      ))}
      <mesh position={[0, 1.98, 0]} castShadow>
        <sphereGeometry args={[0.17, 20, 16]} />
        <meshStandardMaterial color="#c58f6c" roughness={0.6} />
      </mesh>
      <mesh position={[0, 2.0, 0]}>
        <sphereGeometry args={[0.19, 20, 12, 0, TAU, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#e7ecef" roughness={0.4} />
      </mesh>
      <mesh position={[0, 2.0, 0.15]}>
        <boxGeometry args={[0.27, 0.07, 0.06]} />
        <meshStandardMaterial color="#0b1f17" emissive="#4cecaa" emissiveIntensity={1.6} toneMapped={false} />
      </mesh>
      <mesh position={[0, 1.89, 0.16]}>
        <boxGeometry args={[0.15, 0.1, 0.08]} />
        <meshStandardMaterial color="#202326" />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.1, 1.88, 0.19]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.045, 0.045, 0.06, 12]} />
          <meshStandardMaterial color="#ffb547" />
        </mesh>
      ))}
      {/* backpack sprayer */}
      <mesh position={[0, 1.42, -0.34]} castShadow>
        <cylinderGeometry args={[0.17, 0.17, 0.64, 18]} />
        <meshStandardMaterial color="#ffb547" metalness={0.3} roughness={0.45} />
      </mesh>
      <mesh position={[0, 1.78, -0.34]}>
        <cylinderGeometry args={[0.08, 0.08, 0.07, 14]} />
        <meshStandardMaterial color="#202326" />
      </mesh>
      <mesh geometry={hose}>
        <meshStandardMaterial color="#202326" />
      </mesh>
      <group ref={armL} position={[-0.33, 1.64, 0]} rotation={[0.1, 0, 0.12]}>
        <mesh position={[0, -0.3, 0]} castShadow>
          <capsuleGeometry args={[0.075, 0.46, 4, 8]} />
          <meshStandardMaterial color={coverall} />
        </mesh>
      </group>
      <group ref={armR} position={[0.33, 1.64, 0]} rotation-order="YXZ">
        <group rotation-x={-1.15}>
          <mesh position={[0, -0.3, 0]} castShadow>
            <capsuleGeometry args={[0.075, 0.46, 4, 8]} />
            <meshStandardMaterial color={coverall} />
          </mesh>
          <group position={[0, -0.62, 0]} rotation-x={1.15 - 0.12}>
            <mesh position={[0, 0, 0.46]} rotation-x={Math.PI / 2}>
              <cylinderGeometry args={[0.02, 0.02, 0.95, 8]} />
              <meshStandardMaterial color="#9aa5ad" metalness={0.8} roughness={0.25} />
            </mesh>
            <mesh position={[0, 0, 0.95]} rotation-x={Math.PI / 2}>
              <coneGeometry args={[0.045, 0.1, 10]} />
              <meshStandardMaterial color="#4cecaa" emissive="#4cecaa" emissiveIntensity={2} toneMapped={false} />
            </mesh>
            <object3D ref={nozzle} position={[0, 0, 1.0]} />
          </group>
        </group>
      </group>
    </group>
  );
}

const MIST = 900;
function Spray({ world }) {
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MIST * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(MIST), 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(MIST), 1).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 80);
    return g;
  }, []);
  const sim = useMemo(() => ({ vel: new Float32Array(MIST * 3), age: new Float32Array(MIST).fill(99), life: new Float32Array(MIST).fill(1), next: 0, carry: 0 }), []);
  const uniforms = useMemo(() => ({ uMap: { value: mistTexture() }, uColor: { value: new THREE.Color('#8ff5c9') } }), []);

  useFrame((_, dt) => {
    const d = Math.min(dt, 0.05);
    const pos = geo.attributes.position.array;
    const alpha = geo.attributes.aAlpha.array;
    const size = geo.attributes.aSize.array;
    const { tech } = world;

    if (tech.spraying) {
      sim.carry += d * 260;
      const n = Math.floor(sim.carry);
      sim.carry -= n;
      const dx = Math.sin(tech.aimYaw);
      const dz = Math.cos(tech.aimYaw);
      for (let k = 0; k < n; k++) {
        const i = sim.next;
        sim.next = (sim.next + 1) % MIST;
        pos[i * 3] = tech.nozzle.x;
        pos[i * 3 + 1] = tech.nozzle.y;
        pos[i * 3 + 2] = tech.nozzle.z;
        const sp = 4.5 + Math.random() * 3;
        sim.vel[i * 3] = dx * sp + (Math.random() - 0.5) * 2.2;
        sim.vel[i * 3 + 1] = 0.3 + (Math.random() - 0.3) * 1.2;
        sim.vel[i * 3 + 2] = dz * sp + (Math.random() - 0.5) * 2.2;
        sim.age[i] = 0;
        sim.life[i] = 0.8 + Math.random() * 0.7;
      }
    }

    const drag = Math.exp(-d * 2.6);
    for (let i = 0; i < MIST; i++) {
      const a = (sim.age[i] += d);
      if (a > sim.life[i]) {
        alpha[i] = 0;
        continue;
      }
      sim.vel[i * 3] *= drag;
      sim.vel[i * 3 + 1] = sim.vel[i * 3 + 1] * drag - 1.2 * d;
      sim.vel[i * 3 + 2] *= drag;
      pos[i * 3] += sim.vel[i * 3] * d;
      pos[i * 3 + 1] = Math.max(0.05, pos[i * 3 + 1] + sim.vel[i * 3 + 1] * d);
      pos[i * 3 + 2] += sim.vel[i * 3 + 2] * d;
      const t = a / sim.life[i];
      alpha[i] = (1 - t) * 0.85;
      size[i] = 0.3 + t * 1.6;
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;
  });

  return (
    <points geometry={geo} frustumCulled={false}>
      <shaderMaterial
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        vertexShader={`
          attribute float aAlpha; attribute float aSize; varying float vA;
          void main() {
            vA = aAlpha;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = aSize * (260.0 / -mv.z);
            gl_Position = projectionMatrix * mv;
          }`}
        fragmentShader={`
          uniform sampler2D uMap; uniform vec3 uColor; varying float vA;
          void main() {
            float m = texture2D(uMap, gl_PointCoord).a;
            if (vA * m < 0.004) discard;
            gl_FragColor = vec4(uColor * vA * m, vA * m);
          }`}
      />
    </points>
  );
}

function Bugs({ world, count, onSquash }) {
  const mesh = useRef();
  const timeU = useMemo(() => ({ value: 0 }), []);
  const geometry = useMemo(() => addInstanceAttributes(createBugGeometry(), count), [count]);
  const material = useMemo(() => createBugMaterial(timeU), [timeU]);
  const bugs = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        theta0: Math.random() * TAU,
        r: 2.95 + Math.random() * 3.9,
        omega: (0.1 + Math.random() * 0.22) * (Math.random() < 0.5 ? -1 : 1),
        wob: Math.random() * TAU,
        scale: 0.3 + Math.random() * 0.14,
        color: new THREE.Color(BUG_COLORS[i % BUG_COLORS.length]),
        order: Math.random(),
        deadAt: -1,
        killP: -1,
        manual: false,
        x: 0,
        z: 0,
        yaw: 0,
      })),
    [count],
  );
  const tmp = useMemo(
    () => ({
      m: new THREE.Matrix4(), q: new THREE.Quaternion(), qr: new THREE.Quaternion(), p: new THREE.Vector3(), s: new THREE.Vector3(),
      c: new THREE.Color(), grey: new THREE.Color('#5d5f60'), Y: new THREE.Vector3(0, 1, 0), Z: new THREE.Vector3(0, 0, 1),
    }),
    [],
  );

  useLayoutEffect(() => {
    const m = mesh.current;
    bugs.forEach((b, i) => m.setColorAt(i, b.color));
    m.instanceColor.needsUpdate = true;
    // Bugs move every frame; a fixed bound keeps click picking correct.
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 40);
  }, [bugs]);

  useFrame(() => {
    const t = world.t;
    timeU.value = t;
    const { p, tech } = world;
    const m = mesh.current;
    const deadAttr = geometry.attributes.aDead;
    const zr2 = 2.5 * 2.5;

    for (let i = 0; i < count; i++) {
      const b = bugs[i];
      if (b.deadAt < 0) {
        const th = b.theta0 + b.omega * t;
        const r = b.r + Math.sin(t * 0.6 + b.wob) * 0.45;
        b.x = r * Math.cos(th);
        b.z = r * Math.sin(th);
        const dir = Math.sign(b.omega);
        b.yaw = Math.atan2(-Math.sin(th) * dir, Math.cos(th) * dir) + Math.sin(t * 2.3 + b.wob) * 0.35;
        const hit = tech.spraying && (b.x - tech.zone.x) ** 2 + (b.z - tech.zone.z) ** 2 < zr2;
        if (hit || p > 0.76 + b.order * 0.08) {
          b.deadAt = t;
          b.killP = Math.min(p, 0.76 + b.order * 0.08);
          b.manual = false;
        }
      } else if (!b.manual && p < b.killP - 0.004) {
        b.deadAt = -1; // scrolled back: revive
      } else if (b.manual && t - b.deadAt > 4 && p < 0.7) {
        b.deadAt = -1;
        b.manual = false;
        b.theta0 = Math.random() * TAU - b.omega * t; // respawn elsewhere on the ring
      }

      const dead = b.deadAt >= 0;
      const age = dead ? t - b.deadAt : 0;
      let s = b.scale;
      let sx = 1;
      let sy = 1;
      let sz = 1;
      let y = 0;
      let deadAmt = 0;
      tmp.q.setFromAxisAngle(tmp.Y, b.yaw);
      if (dead && b.manual) {
        deadAmt = 1;
        sx = 1.35;
        sy = 0.16;
        sz = 1.15;
        if (age > 2.6) s *= Math.max(0, 1 - (age - 2.6) / 0.8);
      } else if (dead) {
        const flip = Math.min(1, age / 0.35);
        tmp.qr.setFromAxisAngle(tmp.Z, Math.PI * flip);
        tmp.q.multiply(tmp.qr);
        y = b.scale * (0.42 * flip + 0.6 * Math.sin(flip * Math.PI));
        deadAmt = Math.min(1, age / 0.3);
        if (age > 1.3) s *= Math.max(0, 1 - (age - 1.3) / 0.7);
      }
      tmp.p.set(b.x, y, b.z);
      tmp.s.set(s * sx, s * sy, s * sz);
      tmp.m.compose(tmp.p, tmp.q, tmp.s);
      m.setMatrixAt(i, tmp.m);
      deadAttr.array[i] = deadAmt;
      tmp.c.copy(b.color).lerp(tmp.grey, deadAmt * 0.7);
      m.setColorAt(i, tmp.c);
    }
    m.instanceMatrix.needsUpdate = true;
    m.instanceColor.needsUpdate = true;
    deadAttr.needsUpdate = true;
  });

  const squash = (e) => {
    e.stopPropagation();
    const b = bugs[e.instanceId];
    if (!b || b.deadAt >= 0 || world.p > 0.3) return;
    b.deadAt = world.t;
    b.manual = true;
    onSquash && onSquash(b.x, b.z);
  };

  return (
    <instancedMesh
      ref={mesh}
      args={[geometry, material, count]}
      castShadow
      onClick={squash}
      onPointerOver={() => world.p < 0.3 && (document.body.style.cursor = 'crosshair')}
      onPointerOut={() => (document.body.style.cursor = '')}
    />
  );
}

const SPLATS = 16;
function Splats({ world }) {
  const refs = useRef([]);
  useFrame(() => {
    world.splats.forEach((s, i) => {
      const m = refs.current[i];
      if (!m) return;
      const age = world.t - s.t;
      const o = age < 0 ? 0 : Math.max(0, 1 - age / 3.2);
      m.visible = o > 0;
      m.position.set(s.x, 0.02, s.z);
      m.scale.setScalar(0.5 + Math.min(1, age * 6) * 0.5);
      m.material.opacity = o * 0.85;
    });
  });
  return Array.from({ length: SPLATS }, (_, i) => (
    <mesh key={i} ref={(el) => (refs.current[i] = el)} rotation-x={-Math.PI / 2} visible={false}>
      <circleGeometry args={[0.32, 9]} />
      <meshBasicMaterial color="#c4f25c" transparent depthWrite={false} toneMapped={false} />
    </mesh>
  ));
}

function ReportCard({ world }) {
  const group = useRef();
  const tex = useMemo(() => reportTexture(), []);
  useFrame(() => {
    const s = smooth(0.85, 0.96, world.p);
    const g = group.current;
    g.visible = s > 0.001;
    g.position.set(lerp(FRONT.x + 0.5, -1.5, s), lerp(1.3, 2.4, s) + Math.sin(world.t * 1.4) * 0.05 * s, lerp(FRONT.z + 0.4, 7.9, s));
    g.rotation.set(lerp(-0.8, -0.04, s), lerp(Math.PI * 2, 0.12, s), lerp(0.5, 0.02, s));
    g.scale.setScalar(lerp(0.15, 1, s));
  });
  return (
    <group ref={group} visible={false}>
      <mesh position-z={-0.01} scale={1.08}>
        <planeGeometry args={[1.5, 1.95]} />
        <meshBasicMaterial color="#22d68f" transparent opacity={0.35} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
      <mesh>
        <planeGeometry args={[1.5, 1.95]} />
        <meshBasicMaterial map={tex} toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

function Lights({ world }) {
  const threat = useRef();
  const clean = useRef();
  useFrame(() => {
    threat.current.intensity = 26 * (1 - world.clean) * (0.8 + 0.2 * Math.sin(world.t * 9));
    clean.current.intensity = 22 * world.clean;
  });
  return (
    <>
      <hemisphereLight args={['#9fd8ff', '#1a0f0a', 0.55]} />
      <directionalLight
        castShadow
        position={[7, 13, 8]}
        intensity={1.5}
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-12}
        shadow-camera-right={12}
        shadow-camera-top={12}
        shadow-camera-bottom={-12}
      />
      <pointLight ref={threat} position={[0, 2.4, 2.6]} color="#ff4a2a" distance={16} decay={1.6} />
      <pointLight ref={clean} position={[0, 4.5, 3]} color="#4cecaa" distance={18} decay={1.6} />
    </>
  );
}

function Stars() {
  const geo = useMemo(() => {
    const n = 500;
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const th = Math.random() * TAU;
      const ph = Math.random() * Math.PI * 0.45;
      const r = 55;
      a[i * 3] = r * Math.cos(th) * Math.sin(ph + 0.3);
      a[i * 3 + 1] = r * Math.cos(ph + 0.3);
      a[i * 3 + 2] = r * Math.sin(th) * Math.sin(ph + 0.3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(a, 3));
    return g;
  }, []);
  return (
    <points geometry={geo}>
      <pointsMaterial size={0.12} color="#8ff5c9" transparent opacity={0.5} fog={false} />
    </points>
  );
}

function Scene({ progressRef, onSquash, bugCount }) {
  const world = useMemo(
    () => ({
      p: 0,
      t: 0,
      clean: 0,
      tech: { spraying: false, aimYaw: 0, nozzle: new THREE.Vector3(), zone: new THREE.Vector3(999, 0, 999) },
      splats: Array.from({ length: SPLATS }, () => ({ x: 0, z: 0, t: -99 })),
      nextSplat: 0,
    }),
    [],
  );
  const handleSquash = (x, z) => {
    world.splats[world.nextSplat] = { x, z, t: world.t };
    world.nextSplat = (world.nextSplat + 1) % SPLATS;
    onSquash && onSquash();
  };
  return (
    <>
      <Director world={world} progressRef={progressRef} />
      <Lights world={world} />
      <Stars />
      <Ground world={world} />
      <House world={world} />
      <Technician world={world} />
      <Spray world={world} />
      <Bugs world={world} count={bugCount} onSquash={handleSquash} />
      <Splats world={world} />
      <Shield world={world} />
      <ReportCard world={world} />
    </>
  );
}

function StoryScene({ progressRef, onSquash }) {
  const bugCount = typeof window !== 'undefined' && window.innerWidth < 768 ? 80 : 150;
  return (
    <Canvas
      shadows
      dpr={[1, 1.75]}
      camera={{ fov: 42, position: [0, 6.2, 15.5], near: 0.1, far: 200 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
    >
      <Scene progressRef={progressRef} onSquash={onSquash} bugCount={bugCount} />
    </Canvas>
  );
}

export default memo(StoryScene);
