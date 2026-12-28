import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// A procedural cockroach built from primitives and merged into one geometry,
// so hundreds can be drawn in a single instanced draw call. Legs are tagged
// with a gait phase; the vertex shader animates a tripod walk per instance,
// and curls the legs up when the bug dies.
//
// Local axes: +Z forward, +Y up, X lateral. Feet rest on y = 0.

function tag(geo, mask, phase) {
  const n = geo.attributes.position.count;
  geo.setAttribute('aLegMask', new THREE.Float32BufferAttribute(new Float32Array(n).fill(mask), 1));
  geo.setAttribute('aLegPhase', new THREE.Float32BufferAttribute(new Float32Array(n).fill(phase), 1));
  return geo;
}

const UP = new THREE.Vector3(0, 1, 0);

function segment(a, b, radius, radial = 5) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(radius * 0.7, radius, len, radial, 1);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()));
  g.translate(a.x, a.y, a.z);
  return g;
}

function ellipsoid(sx, sy, sz, x, y, z, w = 20, h = 14) {
  const g = new THREE.SphereGeometry(1, w, h);
  g.scale(sx, sy, sz);
  g.translate(x, y, z);
  return g;
}

const v = (x, y, z) => new THREE.Vector3(x, y, z);

export function createBugGeometry() {
  const parts = [];

  // abdomen + wings, pronotum, head
  parts.push(tag(ellipsoid(0.3, 0.15, 0.56, 0, 0.21, -0.05), 0, 0));
  parts.push(tag(ellipsoid(0.27, 0.11, 0.2, 0, 0.24, 0.42), 0, 0));
  parts.push(tag(ellipsoid(0.12, 0.1, 0.12, 0, 0.18, 0.64, 12, 10), 0, 0));

  // legs: [attach z, knee dz, foot dz, gait phase for the left side]
  const legs = [
    [0.32, 0.18, 0.42, 0],
    [0.05, 0.02, 0.02, Math.PI],
    [-0.22, -0.22, -0.62, 0],
  ];
  for (const side of [-1, 1]) {
    legs.forEach(([z, kz, fz, phase]) => {
      const p = side === -1 ? phase : phase + Math.PI; // tripod gait
      const hip = v(side * 0.2, 0.18, z);
      const knee = v(side * 0.52, 0.34, z + kz);
      const foot = v(side * 0.82, 0.0, z + fz);
      parts.push(tag(segment(hip, knee, 0.03), 1, p));
      parts.push(tag(segment(knee, foot, 0.024), 1, p));
    });
    // antennae
    const a0 = v(side * 0.05, 0.22, 0.74);
    const a1 = v(side * 0.3, 0.36, 1.2);
    const a2 = v(side * 0.55, 0.3, 1.7);
    parts.push(tag(segment(a0, a1, 0.012, 4), 0.35, side * 1.3));
    parts.push(tag(segment(a1, a2, 0.009, 4), 0.35, side * 1.3));
    // cerci
    parts.push(tag(segment(v(side * 0.06, 0.2, -0.58), v(side * 0.16, 0.24, -0.78), 0.014, 4), 0, 0));
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

/** Add per-instance attributes the shader reads: aInst = (phase, speed), aDead = 0..1. */
export function addInstanceAttributes(geometry, count) {
  const inst = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    inst[i * 2] = Math.random() * Math.PI * 2;
    inst[i * 2 + 1] = 14 + Math.random() * 10;
  }
  geometry.setAttribute('aInst', new THREE.InstancedBufferAttribute(inst, 2));
  const dead = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  dead.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('aDead', dead);
  return geometry;
}

export function createBugMaterial(timeUniform) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.32, metalness: 0.25 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.vertexShader =
      'attribute float aLegMask;\nattribute float aLegPhase;\nattribute vec2 aInst;\nattribute float aDead;\nuniform float uTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float reach = abs(position.x);
        float alive = 1.0 - aDead;
        float cycle = uTime * aInst.y + aLegPhase + aInst.x;
        float leg = aLegMask * alive;
        transformed.z += sin(cycle) * leg * reach * 0.3;
        transformed.y += max(0.0, cos(cycle)) * leg * reach * 0.12;
        // death: legs curl in and up, then twitch
        float curl = aDead * step(0.5, aLegMask);
        transformed.x *= mix(1.0, 0.5, curl);
        transformed.y += curl * reach * (0.5 + 0.06 * sin(uTime * 40.0 + aInst.x) * (1.0 - aDead * 0.8));`,
      );
  };
  mat.customProgramCacheKey = () => 'ps-bug-v1';
  return mat;
}

export const BUG_COLORS = ['#4a2412', '#5b2d14', '#3a1c0e', '#6b3518', '#2f170b'];
