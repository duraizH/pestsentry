import { memo, useLayoutEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { addInstanceAttributes, createBugGeometry, createBugMaterial } from './bug';

// One specimen on a scanner platform for the sign-in screen. Click it and it
// flips over; a new one drops in a moment later.
function Specimen({ onKill }) {
  const mesh = useRef();
  const ring = useRef();
  const scan = useRef();
  const timeU = useMemo(() => ({ value: 0 }), []);
  const geometry = useMemo(() => addInstanceAttributes(createBugGeometry(), 1), []);
  const material = useMemo(() => createBugMaterial(timeU), [timeU]);
  const st = useMemo(() => ({ deadAt: -1, spawnAt: 0, m: new THREE.Matrix4(), q: new THREE.Quaternion(), qr: new THREE.Quaternion(), p: new THREE.Vector3(), s: new THREE.Vector3() }), []);

  useLayoutEffect(() => {
    mesh.current.setColorAt(0, new THREE.Color('#5b2d14'));
    mesh.current.instanceColor.needsUpdate = true;
    mesh.current.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 5);
  }, []);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    timeU.value = t;
    if (st.deadAt >= 0 && t - st.deadAt > 1.8) {
      st.deadAt = -1;
      st.spawnAt = t;
    }
    const dead = st.deadAt >= 0;
    const age = dead ? t - st.deadAt : 0;
    const drop = Math.min(1, (t - st.spawnAt) / 0.5);
    st.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t * 0.35);
    let y = (1 - drop * drop) * 3;
    let s = 1.6;
    if (dead) {
      const flip = Math.min(1, age / 0.3);
      st.qr.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI * flip);
      st.q.multiply(st.qr);
      y = s * (0.42 * flip + 0.5 * Math.sin(flip * Math.PI));
      if (age > 1.1) s *= Math.max(0, 1 - (age - 1.1) / 0.6);
    }
    st.p.set(0, y, 0);
    st.s.setScalar(s);
    st.m.compose(st.p, st.q, st.s);
    mesh.current.setMatrixAt(0, st.m);
    mesh.current.instanceMatrix.needsUpdate = true;
    geometry.attributes.aDead.array[0] = dead ? Math.min(1, age / 0.25) : 0;
    geometry.attributes.aDead.needsUpdate = true;

    ring.current.rotation.z = t * 0.4;
    scan.current.position.y = 0.05 + ((Math.sin(t * 1.4) + 1) / 2) * 1.1;
    scan.current.material.opacity = dead ? 0 : 0.5;
  });

  return (
    <group>
      <instancedMesh
        ref={mesh}
        args={[geometry, material, 1]}
        castShadow
        onClick={(e) => {
          e.stopPropagation();
          if (st.deadAt < 0) {
            st.deadAt = timeU.value;
            onKill && onKill();
          }
        }}
        onPointerOver={() => (document.body.style.cursor = 'crosshair')}
        onPointerOut={() => (document.body.style.cursor = '')}
      />
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <circleGeometry args={[2.4, 64]} />
        <meshStandardMaterial color="#0d1318" roughness={0.6} metalness={0.4} />
      </mesh>
      <mesh ref={ring} rotation-x={-Math.PI / 2} position-y={0.01}>
        <ringGeometry args={[2.25, 2.4, 64, 1, 0, Math.PI * 1.6]} />
        <meshBasicMaterial color="#4cecaa" toneMapped={false} />
      </mesh>
      <mesh ref={scan} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[0.2, 2.2, 64]} />
        <meshBasicMaterial color="#4cecaa" transparent opacity={0.5} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
    </group>
  );
}

function BugShowcase({ onKill }) {
  return (
    <Canvas shadows dpr={[1, 1.75]} camera={{ fov: 35, position: [3.6, 3.4, 5.4] }} onCreated={({ camera }) => camera.lookAt(0, 0.5, 0)}>
      <color attach="background" args={['#07090c']} />
      <hemisphereLight args={['#bfe9ff', '#120a06', 0.6]} />
      <directionalLight castShadow position={[3, 6, 4]} intensity={2} shadow-mapSize={[1024, 1024]} />
      <pointLight position={[-2, 1.5, -1]} color="#4cecaa" intensity={8} distance={8} />
      <Specimen onKill={onKill} />
    </Canvas>
  );
}

export default memo(BugShowcase);
