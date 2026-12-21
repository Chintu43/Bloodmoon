import * as THREE from 'three';
import { Terrain } from './Terrain';
import { GraphicsQuality } from '../types/game';

export interface WorldObstacle {
  x: number;
  z: number;
  radius: number;
}

export class ForestEnvironment {
  public group = new THREE.Group();
  public obstacles: WorldObstacle[] = [];
  public moonLight: THREE.DirectionalLight;
  public ambientLight: THREE.HemisphereLight;
  public fillLight: THREE.PointLight;

  private moonGroup = new THREE.Group();
  private particles!: THREE.Points;
  private particlePositions!: Float32Array;
  private particleCount = 180;
  private barkTexture: THREE.CanvasTexture;
  private moonTexture: THREE.CanvasTexture;
  private disposables: Array<{ dispose: () => void }> = [];

  constructor(private scene: THREE.Scene, private terrain: Terrain, quality: GraphicsQuality) {
    this.barkTexture = this.createBarkTexture();
    this.moonTexture = this.createMoonTexture();
    this.disposables.push(this.barkTexture, this.moonTexture);

    // Atmospheric night sky + thin mist (never crushes scene into black)
    this.scene.background = new THREE.Color('#111624');
    this.scene.fog = new THREE.FogExp2('#151320', 0.0085);

    // Balanced Hemisphere night light (cool sky moonlight + natural ground bounce)
    this.ambientLight = new THREE.HemisphereLight('#8aa6db', '#2c3629', 1.35);
    this.group.add(this.ambientLight);

    // Blood Moon Directional Light (silver-crimson tint so skin, armor, grass, and bark stay clear)
    this.moonLight = new THREE.DirectionalLight('#ffd0d4', 1.85);
    this.moonLight.position.set(-45, 58, -95);
    this.moonLight.castShadow = true;
    this.applyShadowQuality(quality);
    this.moonLight.shadow.camera.near = 10;
    this.moonLight.shadow.camera.far = 200;
    const d = 52;
    this.moonLight.shadow.camera.left = -d;
    this.moonLight.shadow.camera.right = d;
    this.moonLight.shadow.camera.top = d;
    this.moonLight.shadow.camera.bottom = -d;
    this.moonLight.shadow.bias = -0.0005;
    this.group.add(this.moonLight);

    // Subtle cool-blue night fill light + player follow light
    this.fillLight = new THREE.PointLight('#9ab8f5', 1.4, 55);
    this.fillLight.position.set(0, 7, 10);
    this.group.add(this.fillLight);

    this.buildBloodMoon();
    this.buildStars();
    this.buildForest(quality);
    this.buildParticles(quality);

    this.scene.add(this.group);
  }

  public setAtmosphere(fogDensity: number, moonIntensity: number): void {
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.density = fogDensity;
    }
    this.moonLight.intensity = moonIntensity;
  }

  public applyShadowQuality(quality: GraphicsQuality): void {
    const size = quality === 'high' ? 2048 : quality === 'medium' ? 1024 : 512;
    this.moonLight.castShadow = quality !== 'low';
    if (this.moonLight.shadow.mapSize.width !== size) {
      this.moonLight.shadow.mapSize.set(size, size);
      if (this.moonLight.shadow.map) {
        this.moonLight.shadow.map.dispose();
        this.moonLight.shadow.map = null;
      }
    }
  }

  private buildBloodMoon(): void {
    this.moonGroup.position.set(-48, 52, -105);

    const moonGeo = new THREE.SphereGeometry(13, 32, 32);
    const moonMat = new THREE.MeshBasicMaterial({
      map: this.moonTexture,
      color: '#ff3b45',
      fog: false
    });
    const moonMesh = new THREE.Mesh(moonGeo, moonMat);
    this.moonGroup.add(moonMesh);

    // Outer crimson halo
    const haloGeo = new THREE.PlaneGeometry(48, 48);
    const haloCanvas = document.createElement('canvas');
    haloCanvas.width = 128;
    haloCanvas.height = 128;
    const ctx = haloCanvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(64, 64, 12, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255, 45, 55, 0.72)');
    grad.addColorStop(0.45, 'rgba(180, 15, 25, 0.28)');
    grad.addColorStop(1, 'rgba(100, 0, 10, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    const haloTex = new THREE.CanvasTexture(haloCanvas);
    const haloMat = new THREE.MeshBasicMaterial({
      map: haloTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false
    });
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    haloMesh.lookAt(0, 2, 0);
    this.moonGroup.add(haloMesh);

    this.disposables.push(moonGeo, moonMat, haloGeo, haloTex, haloMat);
    this.group.add(this.moonGroup);
  }

  private buildStars(): void {
    const count = 450;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.42;
      const r = 155;
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi) + 12;
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: '#ffd6da',
      size: 0.7,
      transparent: true,
      opacity: 0.65,
      fog: false
    });
    const stars = new THREE.Points(geo, mat);
    this.disposables.push(geo, mat);
    this.group.add(stars);
  }

  private buildForest(quality: GraphicsQuality): void {
    const treeCount = quality === 'high' ? 320 : quality === 'medium' ? 230 : 140;
    const rockCount = quality === 'high' ? 75 : quality === 'medium' ? 50 : 30;
    const bushCount = quality === 'high' ? 140 : quality === 'medium' ? 95 : 50;
    const logCount = 26;

    // Geometries & Materials for Instanced Trees
    const trunkGeo = new THREE.CylinderGeometry(0.38, 0.88, 16, 9);
    trunkGeo.translate(0, 8, 0);
    const trunkMat = new THREE.MeshStandardMaterial({
      map: this.barkTexture,
      color: '#5a4335',
      roughness: 0.92
    });

    const crownLowerGeo = new THREE.ConeGeometry(3.8, 8.8, 8);
    crownLowerGeo.translate(0, 11.5, 0);
    const crownUpperGeo = new THREE.ConeGeometry(2.7, 8.2, 8);
    crownUpperGeo.translate(0, 16.5, 0);
    const foliageMat = new THREE.MeshStandardMaterial({
      color: '#1e3522',
      roughness: 0.88
    });

    const rootGeo = new THREE.ConeGeometry(0.95, 2.2, 5);
    rootGeo.translate(0, 0.8, 0);

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const crownsLow = new THREE.InstancedMesh(crownLowerGeo, foliageMat, treeCount);
    const crownsHigh = new THREE.InstancedMesh(crownUpperGeo, foliageMat, treeCount);
    const roots = new THREE.InstancedMesh(rootGeo, trunkMat, treeCount);

    trunks.castShadow = true;
    trunks.receiveShadow = true;
    crownsLow.castShadow = true;
    crownsHigh.castShadow = true;

    const dummy = new THREE.Object3D();
    const placed: Array<{ x: number; z: number }> = [];

    for (let i = 0; i < treeCount; i++) {
      let x = 0;
      let z = 0;
      let tries = 0;
      do {
        // Keep central combat clearing (r < 17) open, inner forest (17..48), dense outer forest (48..112)
        const isInner = i < treeCount * 0.25;
        const r = isInner ? 17 + Math.random() * 29 : 46 + Math.random() * 68;
        const angle = Math.random() * Math.PI * 2;
        x = Math.cos(angle) * r;
        z = Math.sin(angle) * r;
        tries++;
      } while (
        tries < 15 &&
        placed.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 22)
      );

      placed.push({ x, z });
      const y = this.terrain.getHeightAt(x, z);
      const scaleXZ = 0.8 + Math.random() * 0.7;
      const scaleY = 0.85 + Math.random() * 0.75;
      const rotY = Math.random() * Math.PI * 2;

      dummy.position.set(x, y - 0.3, z);
      dummy.rotation.set((Math.random() - 0.5) * 0.05, rotY, (Math.random() - 0.5) * 0.05);
      dummy.scale.set(scaleXZ, scaleY, scaleXZ);
      dummy.updateMatrix();

      trunks.setMatrixAt(i, dummy.matrix);
      crownsLow.setMatrixAt(i, dummy.matrix);
      crownsHigh.setMatrixAt(i, dummy.matrix);
      roots.setMatrixAt(i, dummy.matrix);

      if (Math.hypot(x, z) < this.terrain.playableRadius + 4) {
        this.obstacles.push({ x, z, radius: 0.9 * scaleXZ });
      }
    }

    this.group.add(trunks, crownsLow, crownsHigh, roots);
    this.disposables.push(trunkGeo, trunkMat, crownLowerGeo, crownUpperGeo, foliageMat, rootGeo);

    // Rocks
    const rockGeo = new THREE.DodecahedronGeometry(1.1, 1);
    const rockMat = new THREE.MeshStandardMaterial({ color: '#2b282c', roughness: 0.92 });
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    rocks.castShadow = true;
    rocks.receiveShadow = true;

    for (let i = 0; i < rockCount; i++) {
      const r = 13 + Math.random() * 58;
      const a = Math.random() * Math.PI * 2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = this.terrain.getHeightAt(x, z);
      const s = 0.6 + Math.random() * 1.4;
      dummy.position.set(x, y + s * 0.25, z);
      dummy.rotation.set(Math.random() * 2, Math.random() * 2, Math.random() * 2);
      dummy.scale.set(s * 1.2, s * 0.75, s);
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
      if (r < this.terrain.playableRadius + 2 && s > 1.0) {
        this.obstacles.push({ x, z, radius: s * 0.95 });
      }
    }
    this.group.add(rocks);
    this.disposables.push(rockGeo, rockMat);

    // Bushes
    const bushGeo = new THREE.DodecahedronGeometry(0.85, 1);
    const bushMat = new THREE.MeshStandardMaterial({ color: '#172819', roughness: 0.95 });
    const bushes = new THREE.InstancedMesh(bushGeo, bushMat, bushCount);
    for (let i = 0; i < bushCount; i++) {
      const r = 14 + Math.random() * 68;
      const a = Math.random() * Math.PI * 2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = this.terrain.getHeightAt(x, z);
      const s = 0.6 + Math.random() * 1.1;
      dummy.position.set(x, y + s * 0.3, z);
      dummy.rotation.set(0, Math.random() * Math.PI, 0);
      dummy.scale.set(s * 1.3, s * 0.85, s * 1.3);
      dummy.updateMatrix();
      bushes.setMatrixAt(i, dummy.matrix);
    }
    this.group.add(bushes);
    this.disposables.push(bushGeo, bushMat);

    // Fallen Logs
    const logGeo = new THREE.CylinderGeometry(0.32, 0.4, 4.8, 7);
    logGeo.rotateZ(Math.PI / 2);
    const logs = new THREE.InstancedMesh(logGeo, trunkMat, logCount);
    logs.castShadow = true;
    logs.receiveShadow = true;
    for (let i = 0; i < logCount; i++) {
      const r = 15 + Math.random() * 45;
      const a = Math.random() * Math.PI * 2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = this.terrain.getHeightAt(x, z);
      dummy.position.set(x, y + 0.2, z);
      dummy.rotation.set(0, Math.random() * Math.PI, 0.05);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      logs.setMatrixAt(i, dummy.matrix);
    }
    this.group.add(logs);
    this.disposables.push(logGeo);
  }

  private buildParticles(quality: GraphicsQuality): void {
    this.particleCount = quality === 'high' ? 220 : quality === 'medium' ? 140 : 60;
    this.particlePositions = new Float32Array(this.particleCount * 3);
    for (let i = 0; i < this.particleCount; i++) {
      const r = Math.random() * 52;
      const a = Math.random() * Math.PI * 2;
      this.particlePositions[i * 3] = Math.cos(a) * r;
      this.particlePositions[i * 3 + 1] = 0.6 + Math.random() * 8;
      this.particlePositions[i * 3 + 2] = Math.sin(a) * r;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.particlePositions, 3));
    const mat = new THREE.PointsMaterial({
      color: '#ff525e',
      size: 0.22,
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.particles = new THREE.Points(geo, mat);
    this.disposables.push(geo, mat);
    this.group.add(this.particles);
  }

  public update(dt: number, elapsed: number, playerPos?: THREE.Vector3): void {
    if (playerPos) {
      this.fillLight.position.set(playerPos.x + 2, playerPos.y + 5.5, playerPos.z + 3.5);
    }
    const pos = this.particles.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < this.particleCount; i++) {
      let y = pos.getY(i) + dt * (0.25 + (i % 5) * 0.08);
      const x = pos.getX(i) + Math.sin(elapsed * 0.6 + i) * dt * 0.25;
      if (y > 9.5) y = 0.5;
      pos.setY(i, y);
      pos.setX(i, x);
    }
    pos.needsUpdate = true;
  }

  private createBarkTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#3b2b22';
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 180; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(20, 13, 10, 0.55)' : 'rgba(72, 54, 42, 0.35)';
      ctx.fillRect(Math.random() * 128, Math.random() * 128, 2 + Math.random() * 3, 14 + Math.random() * 24);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 6);
    return tex;
  }

  private createMoonTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(110, 105, 18, 128, 128, 128);
    grad.addColorStop(0, '#ff8a8a');
    grad.addColorStop(0.55, '#d61f2c');
    grad.addColorStop(1, '#6e0912');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    // Subtle moon craters
    for (let i = 0; i < 28; i++) {
      ctx.fillStyle = 'rgba(75, 5, 12, 0.25)';
      ctx.beginPath();
      ctx.arc(Math.random() * 256, Math.random() * 256, 6 + Math.random() * 24, 0, Math.PI * 2);
      ctx.fill();
    }
    return new THREE.CanvasTexture(canvas);
  }

  public dispose(): void {
    this.scene.remove(this.group);
    this.disposables.forEach((d) => d.dispose());
  }
}
