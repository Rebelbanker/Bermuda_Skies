// Turns a Blender-exported model (js/models/*.js, see tools/blender/) into Three.js objects. Synchronous, no loaders.
import * as THREE from 'three';

function bytes(b64) {
  const s = atob(b64), a = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
  return a.buffer;
}

/** @returns {{ root: THREE.Group, nodes: Object<string, THREE.Object3D> }} nodes by their Blender object name */
export function buildModel(data) {
  const materials = {};
  for (const [name, m] of Object.entries(data.materials)) {
    materials[name] = m.kind === 'canopy'
      ? new THREE.MeshStandardMaterial({ color: m.color, metalness: 0.1, roughness: 0.1, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false })
      : m.kind === 'glass'
      ? new THREE.MeshBasicMaterial({ color: m.color, side: THREE.DoubleSide })
      : new THREE.MeshStandardMaterial({ color: m.color, metalness: m.metal, roughness: m.rough });
  }
  const root = new THREE.Group(), nodes = {};
  for (const rec of data.nodes) {
    let obj;
    if (!rec.parts) {
      obj = new THREE.Group();
      obj.position.fromArray(rec.pos);
      if (rec.axis) obj.userData.axis = new THREE.Vector3().fromArray(rec.axis);      // hinge line
    } else {
      const meshes = rec.parts.map((p) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bytes(p.pos)), 3));
        g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bytes(p.nrm)), 3, true));
        g.setIndex(new THREE.BufferAttribute(p.big ? new Uint32Array(bytes(p.idx)) : new Uint16Array(bytes(p.idx)), 1));
        const mesh = new THREE.Mesh(g, materials[p.mat].clone());       // own material: toonify disposes the originals
        for (const f of rec.flags || []) mesh.userData[f] = true;
        return mesh;
      });
      if (meshes.length === 1) obj = meshes[0];
      else { obj = new THREE.Group(); obj.add(...meshes); }
    }
    obj.name = rec.name;
    nodes[rec.name] = obj;
    (rec.parent ? nodes[rec.parent] : root).add(obj);
  }
  return { root, nodes };
}
