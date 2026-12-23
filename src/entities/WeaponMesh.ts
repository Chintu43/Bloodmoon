import * as THREE from 'three';
import { WeaponId } from '../types/game';

export function buildWeaponMesh(weaponId: WeaponId): THREE.Group {
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.85, roughness: 0.22 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: '#27272a', metalness: 0.72, roughness: 0.38 });
  const gripMat = new THREE.MeshStandardMaterial({ color: '#1c1412', roughness: 0.85 });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#eab308', metalness: 0.85, roughness: 0.28 });
  const crimsonGlow = new THREE.MeshStandardMaterial({
    color: '#991b1b',
    emissive: '#ef4444',
    emissiveIntensity: 0.65,
    metalness: 0.6,
    roughness: 0.25
  });

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, pos: [number, number, number], rot: [number, number, number] = [0, 0, 0]) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...pos);
    m.rotation.set(...rot);
    m.castShadow = true;
    g.add(m);
    return m;
  };

  // Orient weapon along +Z / -Y from hand grip
  switch (weaponId) {
    case 'katana': {
      add(new THREE.CylinderGeometry(0.018, 0.018, 0.28, 8), gripMat, [0, 0, -0.05], [Math.PI / 2, 0, 0]);
      add(new THREE.CylinderGeometry(0.055, 0.055, 0.014, 12), goldMat, [0, 0, 0.09], [Math.PI / 2, 0, 0]);
      add(new THREE.BoxGeometry(0.012, 0.036, 0.92), steel, [0, 0.01, 0.56], [-0.04, 0, 0]);
      break;
    }
    case 'dual_daggers': {
      add(new THREE.CylinderGeometry(0.015, 0.015, 0.16, 8), gripMat, [0, 0, -0.02], [Math.PI / 2, 0, 0]);
      add(new THREE.BoxGeometry(0.05, 0.014, 0.018), darkMetal, [0, 0, 0.06]);
      add(new THREE.ConeGeometry(0.024, 0.38, 4), steel, [0, 0, 0.26], [Math.PI / 2, 0, 0]);
      break;
    }
    case 'battle_axe': {
      add(new THREE.CylinderGeometry(0.022, 0.024, 1.05, 8), darkMetal, [0, 0, 0.36], [Math.PI / 2, 0, 0]);
      add(new THREE.BoxGeometry(0.04, 0.26, 0.24), steel, [0, 0.08, 0.78]);
      add(new THREE.BoxGeometry(0.04, 0.18, 0.14), steel, [0, -0.06, 0.78]);
      break;
    }
    case 'twin_blades': {
      add(new THREE.CylinderGeometry(0.016, 0.016, 0.22, 8), gripMat, [0, 0, 0], [Math.PI / 2, 0, 0]);
      const bladeMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.4, metalness: 0.8, roughness: 0.2 });
      add(new THREE.BoxGeometry(0.014, 0.042, 0.68), bladeMat, [0, 0, 0.44]);
      break;
    }
    case 'war_hammer': {
      add(new THREE.CylinderGeometry(0.024, 0.026, 1.08, 8), gripMat, [0, 0, 0.38], [Math.PI / 2, 0, 0]);
      add(new THREE.BoxGeometry(0.32, 0.22, 0.22), darkMetal, [0, 0.02, 0.84]);
      add(new THREE.BoxGeometry(0.34, 0.16, 0.16), goldMat, [0, 0.02, 0.84]);
      break;
    }
    case 'compact_shotgun': {
      add(new THREE.BoxGeometry(0.055, 0.1, 0.22), gripMat, [0, -0.04, 0.04], [-0.25, 0, 0]);
      add(new THREE.BoxGeometry(0.065, 0.085, 0.38), darkMetal, [0, 0.02, 0.22]);
      add(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 8), steel, [0, 0.05, 0.48], [Math.PI / 2, 0, 0]);
      add(new THREE.CylinderGeometry(0.016, 0.016, 0.42, 8), darkMetal, [0, 0.01, 0.42], [Math.PI / 2, 0, 0]);
      break;
    }
    case 'spear': {
      add(new THREE.CylinderGeometry(0.018, 0.02, 1.55, 8), gripMat, [0, 0, 0.52], [Math.PI / 2, 0, 0]);
      add(new THREE.ConeGeometry(0.042, 0.36, 4), steel, [0, 0, 1.44], [Math.PI / 2, 0, 0]);
      break;
    }
    case 'scythe': {
      add(new THREE.CylinderGeometry(0.02, 0.022, 1.45, 8), darkMetal, [0, 0, 0.48], [Math.PI / 2, 0, 0]);
      const scytheMat = new THREE.MeshStandardMaterial({ color: '#c084fc', emissive: '#6b21a8', emissiveIntensity: 0.45, metalness: 0.8, roughness: 0.2 });
      add(new THREE.BoxGeometry(0.025, 0.48, 0.14), scytheMat, [0, 0.22, 1.12], [0.45, 0, 0]);
      add(new THREE.ConeGeometry(0.05, 0.36, 4), steel, [0, 0.44, 0.96], [-1.25, 0, 0]);
      break;
    }
    case 'dual_swords': {
      add(new THREE.CylinderGeometry(0.017, 0.017, 0.22, 8), gripMat, [0, 0, -0.02], [Math.PI / 2, 0, 0]);
      add(new THREE.BoxGeometry(0.09, 0.02, 0.02), goldMat, [0, 0, 0.09]);
      add(new THREE.BoxGeometry(0.016, 0.045, 0.82), steel, [0, 0, 0.5]);
      break;
    }
    case 'blood_moon_blade': {
      add(new THREE.CylinderGeometry(0.022, 0.022, 0.32, 8), gripMat, [0, 0, -0.04], [Math.PI / 2, 0, 0]);
      add(new THREE.BoxGeometry(0.18, 0.035, 0.035), goldMat, [0, 0, 0.12]);
      add(new THREE.BoxGeometry(0.025, 0.11, 1.18), crimsonGlow, [0, 0, 0.72]);
      break;
    }
  }

  return g;
}
