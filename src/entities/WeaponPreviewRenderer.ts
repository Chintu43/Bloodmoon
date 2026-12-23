import * as THREE from 'three';
import { WeaponId } from '../types/game';
import { WEAPON_MAP } from '../data/weapons';
import { buildWeaponMesh } from './WeaponMesh';

const snapshotCache = new Map<WeaponId, string>();

export function getWeaponPreviewDataUrl(weaponId: WeaponId): string {
  const cached = snapshotCache.get(weaponId);
  if (cached) return cached;

  try {
    const width = 280;
    const height = 160;
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(width, height, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.35;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 20);

    // Studio rim & key lighting for realistic metallic reflections
    scene.add(new THREE.AmbientLight('#8fa8c8', 0.9));
    const keyLight = new THREE.DirectionalLight('#fff5eb', 2.4);
    keyLight.position.set(3, 4, 4);
    scene.add(keyLight);

    const wDef = WEAPON_MAP[weaponId];
    const rimLight = new THREE.DirectionalLight(wDef?.color || '#ff3b45', 2.2);
    rimLight.position.set(-3, 2, -2);
    scene.add(rimLight);

    const fillLight = new THREE.PointLight('#ff4d5a', 1.2, 10);
    fillLight.position.set(0, -1.2, 2);
    scene.add(fillLight);

    const mesh = buildWeaponMesh(weaponId);
    // Center bounding box & frame nicely at a dramatic diagonal angle
    mesh.rotation.set(0.22, Math.PI * 0.42, -0.32);
    const box = new THREE.Box3().setFromObject(mesh);
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);
    mesh.position.sub(center);

    const maxDim = Math.max(size.x, size.y, size.z, 0.5);
    const dist = (maxDim / 2) / Math.tan((34 * Math.PI) / 360) * 1.38;
    camera.position.set(0, 0.08, dist);
    camera.lookAt(0, 0, 0);

    scene.add(mesh);
    renderer.render(scene, camera);

    const dataUrl = renderer.domElement.toDataURL('image/png');
    snapshotCache.set(weaponId, dataUrl);

    mesh.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        const m = o as THREE.Mesh;
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    });
    renderer.dispose();
    return dataUrl;
  } catch {
    return '';
  }
}
