import * as THREE from 'three';

interface TimedEffect {
  mesh: THREE.Object3D;
  life: number;
  maxLife: number;
  update: (dt: number, progress: number) => void;
  dispose: () => void;
}

export interface Projectile {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  damage: number;
  radius: number;
  life: number;
  fromPlayer: boolean;
  color: string;
}

export class VFXManager {
  private effects: TimedEffect[] = [];
  public projectiles: Projectile[] = [];
  private maxEffects = 48;

  constructor(private scene: THREE.Scene) {}

  private addEffect(eff: TimedEffect): void {
    if (this.effects.length >= this.maxEffects) {
      const oldest = this.effects.shift()!;
      this.scene.remove(oldest.mesh);
      oldest.dispose();
    }
    this.scene.add(eff.mesh);
    this.effects.push(eff);
  }

  public spawnHitSparks(pos: THREE.Vector3, color = '#ff8a3d', count = 10): void {
    const group = new THREE.Group();
    group.position.copy(pos);
    const geo = new THREE.SphereGeometry(0.06, 6, 6);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 });

    const dirs: THREE.Vector3[] = [];
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, mat);
      group.add(m);
      dirs.push(new THREE.Vector3((Math.random() - 0.5) * 7, Math.random() * 5, (Math.random() - 0.5) * 7));
    }

    this.addEffect({
      mesh: group,
      life: 0.32,
      maxLife: 0.32,
      update: (dt, p) => {
        group.children.forEach((c, idx) => {
          c.position.addScaledVector(dirs[idx], dt);
          dirs[idx].y -= 12 * dt;
        });
        mat.opacity = 1 - p;
      },
      dispose: () => {
        geo.dispose();
        mat.dispose();
      }
    });
  }

  public spawnShockwave(pos: THREE.Vector3, color = '#f59e0b', maxRadius = 8): void {
    const geo = new THREE.RingGeometry(0.4, 0.9, 32);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, pos.y + 0.15, pos.z);

    this.addEffect({
      mesh,
      life: 0.48,
      maxLife: 0.48,
      update: (_dt, p) => {
        const s = 1 + p * maxRadius;
        mesh.scale.set(s, s, s);
        mat.opacity = (1 - p) * 0.9;
      },
      dispose: () => {
        geo.dispose();
        mat.dispose();
      }
    });
  }

  public spawnExplosion(pos: THREE.Vector3, color = '#c084fc', maxRadius = 7): void {
    const geo = new THREE.SphereGeometry(0.7, 18, 14);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos);

    this.addEffect({
      mesh,
      life: 0.52,
      maxLife: 0.52,
      update: (_dt, p) => {
        const s = 1 + p * maxRadius;
        mesh.scale.setScalar(s);
        mat.opacity = (1 - p) * 0.85;
      },
      dispose: () => {
        geo.dispose();
        mat.dispose();
      }
    });
    this.spawnShockwave(pos, color, maxRadius * 1.25);
  }

  public spawnLightningBolt(targetPos: THREE.Vector3, color = '#60a5fa'): void {
    const points: THREE.Vector3[] = [];
    const height = 16;
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const jitter = i === 0 || i === 8 ? 0 : 0.75;
      points.push(
        new THREE.Vector3(
          targetPos.x + (Math.random() - 0.5) * jitter,
          targetPos.y + (1 - t) * height,
          targetPos.z + (Math.random() - 0.5) * jitter
        )
      );
    }
    const geo = new THREE.BufferGeometry().setFromPoints(points);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 1 });
    const line = new THREE.Line(geo, mat);

    this.addEffect({
      mesh: line,
      life: 0.35,
      maxLife: 0.35,
      update: (_dt, p) => {
        mat.opacity = 1 - p;
      },
      dispose: () => {
        geo.dispose();
        mat.dispose();
      }
    });
    this.spawnHitSparks(targetPos.clone().add(new THREE.Vector3(0, 0.6, 0)), color, 12);
  }

  public spawnAfterimage(pos: THREE.Vector3, rotY: number): void {
    const geo = new THREE.CylinderGeometry(0.25, 0.25, 1.7, 8);
    const mat = new THREE.MeshBasicMaterial({
      color: '#a855f7',
      transparent: true,
      opacity: 0.6,
      blending: THREE.AdditiveBlending
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, pos.y + 0.9, pos.z);
    mesh.rotation.y = rotY;

    this.addEffect({
      mesh,
      life: 0.4,
      maxLife: 0.4,
      update: (_dt, p) => {
        mat.opacity = (1 - p) * 0.6;
      },
      dispose: () => {
        geo.dispose();
        mat.dispose();
      }
    });
  }

  public spawnProjectile(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    speed: number,
    damage: number,
    fromPlayer: boolean,
    color = '#ff5722',
    radius = 0.32
  ): void {
    const geo = new THREE.SphereGeometry(radius, 12, 10);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.95
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(origin);
    this.scene.add(mesh);

    this.projectiles.push({
      mesh,
      velocity: dir.clone().normalize().multiplyScalar(speed),
      damage,
      radius,
      life: 2.6,
      fromPlayer,
      color
    });
  }

  public removeProjectile(index: number): void {
    const p = this.projectiles[index];
    if (!p) return;
    this.scene.remove(p.mesh);
    p.mesh.geometry.dispose();
    (p.mesh.material as THREE.Material).dispose();
    this.projectiles.splice(index, 1);
  }

  public update(dt: number): void {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i];
      e.life -= dt;
      const progress = Math.min(1, 1 - e.life / e.maxLife);
      e.update(dt, progress);
      if (e.life <= 0) {
        this.scene.remove(e.mesh);
        e.dispose();
        this.effects.splice(i, 1);
      }
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.mesh.position.addScaledVector(p.velocity, dt);
      if (p.life <= 0) {
        this.removeProjectile(i);
      }
    }
  }

  public clearAll(): void {
    this.effects.forEach((e) => {
      this.scene.remove(e.mesh);
      e.dispose();
    });
    this.effects = [];
    while (this.projectiles.length > 0) {
      this.removeProjectile(0);
    }
  }
}
