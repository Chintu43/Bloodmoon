import * as THREE from 'three';

export class Terrain {
  public mesh: THREE.Mesh;
  public readonly size = 260;
  public readonly playableRadius = 48;
  private texture: THREE.CanvasTexture;

  constructor() {
    const segments = 128;
    const geometry = new THREE.PlaneGeometry(this.size, this.size, segments, segments);
    geometry.rotateX(-Math.PI / 2);

    const pos = geometry.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = Terrain.sampleHeight(x, z);
      pos.setY(i, y);

      // Natural ground variation: readable forest floor, moss patches, subtle moonlight
      const n = Math.sin(x * 0.17) * Math.cos(z * 0.19) * 0.5 + 0.5;
      const dist = Math.hypot(x, z);
      const clearingFactor = Math.max(0, 1 - dist / 45);
      colors[i * 3] = 0.2 + n * 0.08 + clearingFactor * 0.06;
      colors[i * 3 + 1] = 0.25 + n * 0.1 + clearingFactor * 0.05;
      colors[i * 3 + 2] = 0.19 + n * 0.06;
    }

    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.computeVertexNormals();

    this.texture = this.createGroundTexture();
    const material = new THREE.MeshStandardMaterial({
      map: this.texture,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.04
    });

    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.receiveShadow = true;
  }

  public static sampleHeight(x: number, z: number): number {
    const dist = Math.hypot(x, z);
    // Gentle undulations inside the combat clearing, taller hills further out
    const clearingBlend = Math.min(1, Math.max(0, (dist - 12) / 38));
    const gentle = Math.sin(x * 0.06) * Math.cos(z * 0.06) * 0.65 + Math.sin(x * 0.13 + z * 0.11) * 0.25;
    const outerHills =
      (Math.sin(x * 0.045) * Math.cos(z * 0.04) * 3.8 +
        Math.cos(x * 0.09 - z * 0.07) * 1.6) *
      clearingBlend;
    return gentle * 0.55 + outerHills;
  }

  public getHeightAt(x: number, z: number): number {
    return Terrain.sampleHeight(x, z);
  }

  private createGroundTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#3b4234';
    ctx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 2400; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const r = 1 + Math.random() * 3.5;
      const shade = Math.random();
      if (shade < 0.45) ctx.fillStyle = 'rgba(34, 40, 28, 0.45)';
      else if (shade < 0.8) ctx.fillStyle = 'rgba(66, 82, 52, 0.4)';
      else ctx.fillStyle = 'rgba(90, 70, 52, 0.38)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(28, 28);
    return tex;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.texture.dispose();
  }
}
