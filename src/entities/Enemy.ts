import * as THREE from 'three';
import { EnemyModel } from './EnemyModel';
import { BossConfig, EnemyType, PowerId } from '../types/game';
import { Terrain } from '../world/Terrain';
import { WorldObstacle } from '../world/ForestEnvironment';
import { VFXManager } from '../combat/VFXManager';
import { AudioManager } from '../audio/AudioManager';

export type EnemyAIState = 'roam' | 'chase' | 'attack' | 'hit' | 'retreat' | 'dead';

export class Enemy {
  public model: EnemyModel;
  public position = new THREE.Vector3();
  public velocity = new THREE.Vector3();
  public rotationY = 0;

  public readonly type: EnemyType;
  public readonly isBoss: boolean;
  public readonly name: string;
  public readonly maxHp: number;
  public hp: number;
  public damage: number;
  public speed: number;
  public readonly attackRange: number;
  public readonly detectionRange: number;
  public readonly radius: number;
  public readonly weakness?: PowerId;
  public readonly isFinalBoss: boolean;

  public state: EnemyAIState = 'roam';
  public removeReady = false;

  private roamTarget = new THREE.Vector3();
  private roamWait = 0;
  private attackCooldown = 1.2;
  private specialCooldown = 3.2;
  private attackAnimTimer = 0;
  private attackHitDone = false;
  private hitStunTimer = 0;
  private stunTimer = 0;
  private slowTimer = 0;
  private retreatTimer = 0;
  private hasRetreated = false;
  private deathTimer = 0;
  private bossPhase = 1;
  private strafeSign = Math.random() < 0.5 ? 1 : -1;

  constructor(
    private scene: THREE.Scene,
    private terrain: Terrain,
    private vfx: VFXManager,
    private audio: AudioManager,
    type: EnemyType,
    spawnPos: THREE.Vector3,
    hpMult: number,
    dmgMult: number,
    bossConfig?: BossConfig
  ) {
    this.type = type;
    this.isBoss = Boolean(bossConfig);
    this.isFinalBoss = Boolean(bossConfig?.isFinalBoss);

    const stats: Record<EnemyType, { hp: number; dmg: number; spd: number; range: number; detect: number }> = {
      shadow_ghost: { hp: 65, dmg: 10, spd: 4.5, range: 2.3, detect: 30 },
      screamer: { hp: 75, dmg: 12, spd: 4.7, range: 2.6, detect: 32 },
      crawler: { hp: 70, dmg: 11, spd: 5.8, range: 2.1, detect: 28 },
      phantom_warrior: { hp: 115, dmg: 15, spd: 4.2, range: 2.5, detect: 32 },
      blood_wraith: { hp: 130, dmg: 17, spd: 4.4, range: 2.6, detect: 34 },
      soul_reaper: { hp: 160, dmg: 20, spd: 4.9, range: 3.1, detect: 36 }
    };

    const base = stats[type];
    const displayNames: Record<EnemyType, string> = {
      shadow_ghost: 'SHADOW GHOST',
      screamer: 'SCREAMER',
      crawler: 'FOREST CRAWLER',
      phantom_warrior: 'PHANTOM WARRIOR',
      blood_wraith: 'BLOOD WRAITH',
      soul_reaper: 'SOUL REAPER'
    };

    this.name = bossConfig ? bossConfig.name : displayNames[type];
    this.maxHp = Math.round(bossConfig ? bossConfig.hp : base.hp * hpMult);
    this.hp = this.maxHp;
    this.damage = Math.round(bossConfig ? bossConfig.damage : base.dmg * dmgMult);
    this.speed = bossConfig ? bossConfig.speed : base.spd;
    this.attackRange = bossConfig ? 3.5 : base.range;
    this.detectionRange = bossConfig ? 48 : base.detect;
    this.radius = bossConfig ? 1.15 : 0.62;
    this.weakness = bossConfig?.weakness;

    const scale = bossConfig ? bossConfig.scale : type === 'phantom_warrior' || type === 'soul_reaper' ? 1.12 : 1.0;
    this.model = new EnemyModel(type, scale, bossConfig?.color, this.isBoss);

    this.position.copy(spawnPos);
    this.position.y = this.terrain.getHeightAt(spawnPos.x, spawnPos.z);
    this.pickRoamTarget();

    this.model.root.position.copy(this.position);
    this.scene.add(this.model.root);
    this.audio.playEnemyScream(this.position, true);
  }

  private pickRoamTarget(): void {
    const a = Math.random() * Math.PI * 2;
    const r = 6 + Math.random() * 24;
    this.roamTarget.set(Math.cos(a) * r, 0, Math.sin(a) * r);
  }

  public takeDamage(
    amount: number,
    knockbackDir: THREE.Vector3,
    knockbackForce: number,
    powerTag?: PowerId,
    stunDuration = 0,
    slowDuration = 0
  ): { dealt: number; isWeakness: boolean } {
    if (this.state === 'dead') return { dealt: 0, isWeakness: false };

    // Shadow Ghost / Soul Reaper occasional sidestep dodge
    if (!this.isBoss && (this.type === 'shadow_ghost' || this.type === 'soul_reaper') && !powerTag && Math.random() < 0.14) {
      const side = new THREE.Vector3(-knockbackDir.z, 0, knockbackDir.x).multiplyScalar(this.strafeSign * 6);
      this.velocity.add(side);
      this.strafeSign *= -1;
    }

    let mult = 1;
    let isWeakness = false;
    if (this.weakness && powerTag === this.weakness) {
      mult = 1.45;
      isWeakness = true;
    }

    const dealt = Math.max(1, Math.round(amount * mult));
    this.hp = Math.max(0, this.hp - dealt);
    this.model.triggerHitFlash();

    const kbResist = this.isBoss ? 0.35 : 1.0;
    this.velocity.x += knockbackDir.x * knockbackForce * kbResist;
    this.velocity.z += knockbackDir.z * knockbackForce * kbResist;

    if (stunDuration > 0) {
      this.stunTimer = Math.max(this.stunTimer, stunDuration * (this.isBoss ? 0.5 : 1));
    }
    if (slowDuration > 0) {
      this.slowTimer = Math.max(this.slowTimer, slowDuration);
    }

    if (this.hp <= 0) {
      this.state = 'dead';
      this.deathTimer = 1.05;
      this.model.playAnim('death', 0.08);
      this.audio.playEnemyDeath(this.position);
      this.vfx.spawnExplosion(this.position.clone().add(new THREE.Vector3(0, 1.1, 0)), '#94a3b8', 2.4);
    } else {
      if (!this.hasRetreated && !this.isBoss && this.hp / this.maxHp < 0.28) {
        this.hasRetreated = true;
        this.retreatTimer = 1.1;
        this.state = 'retreat';
      } else if (!this.isBoss || Math.random() < 0.35) {
        this.hitStunTimer = this.isBoss ? 0.14 : 0.28;
        this.state = 'hit';
        this.model.playAnim('hit', 0.05);
      }

      if (this.isBoss) {
        const ratio = this.hp / this.maxHp;
        if (this.isFinalBoss && ratio < 0.35 && this.bossPhase < 3) {
          this.bossPhase = 3;
          this.speed *= 1.18;
          this.vfx.spawnShockwave(this.position, '#ff1e2d', 10);
          this.audio.playBossIntro();
        } else if (ratio < 0.5 && this.bossPhase < 2) {
          this.bossPhase = 2;
          this.speed *= 1.15;
          this.vfx.spawnShockwave(this.position, '#f97316', 8);
        }
      }
    }

    return { dealt, isWeakness };
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    obstacles: WorldObstacle[],
    onHitPlayer: (damage: number, knockDir: THREE.Vector3, slowSec?: number) => void
  ): void {
    this.model.update(dt);

    if (this.state === 'dead') {
      this.deathTimer -= dt;
      if (this.deathTimer <= 0) {
        this.removeReady = true;
      }
      return;
    }

    if (this.attackCooldown > 0) this.attackCooldown -= dt;
    if (this.specialCooldown > 0) this.specialCooldown -= dt;
    if (this.slowTimer > 0) this.slowTimer -= dt;
    if (this.stunTimer > 0) {
      this.stunTimer -= dt;
      this.applyPhysics(dt, obstacles);
      return;
    }

    if (this.hitStunTimer > 0) {
      this.hitStunTimer -= dt;
      if (this.hitStunTimer <= 0) this.state = 'chase';
      this.applyPhysics(dt, obstacles);
      return;
    }

    const toPlayer = new THREE.Vector3(playerPos.x - this.position.x, 0, playerPos.z - this.position.z);
    const dist = toPlayer.length();
    const dirToPlayer = dist > 0.001 ? toPlayer.clone().divideScalar(dist) : new THREE.Vector3(0, 0, 1);

    if (this.state === 'retreat') {
      this.retreatTimer -= dt;
      this.turnToward(dirToPlayer, dt);
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, -dirToPlayer.x * this.speed * 1.1, dt * 6);
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, -dirToPlayer.z * this.speed * 1.1, dt * 6);
      this.model.playAnim('move', 0.1);
      if (this.retreatTimer <= 0) this.state = 'chase';
      this.applyPhysics(dt, obstacles);
      return;
    }

    if (this.state === 'attack') {
      this.attackAnimTimer -= dt;
      if (!this.attackHitDone && this.attackAnimTimer <= 0.25) {
        this.attackHitDone = true;
        if (dist <= this.attackRange + 0.65) {
          onHitPlayer(this.damage, dirToPlayer, this.type === 'screamer' ? 1.8 : 0);
        }
      }
      if (this.attackAnimTimer <= 0) {
        this.state = 'chase';
      }
      this.applyPhysics(dt, obstacles);
      return;
    }

    this.state = dist <= this.detectionRange ? 'chase' : 'roam';

    if (this.state === 'roam') {
      const toRoam = new THREE.Vector3(this.roamTarget.x - this.position.x, 0, this.roamTarget.z - this.position.z);
      if (toRoam.length() < 1.5) {
        this.roamWait -= dt;
        this.model.playAnim('idle', 0.15);
        if (this.roamWait <= 0) {
          this.pickRoamTarget();
          this.roamWait = 1.4 + Math.random() * 1.8;
        }
      } else {
        toRoam.normalize();
        this.turnToward(toRoam, dt);
        this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, toRoam.x * this.speed * 0.45, dt * 6);
        this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, toRoam.z * this.speed * 0.45, dt * 6);
        this.model.playAnim('move', 0.12);
      }
    } else if (this.state === 'chase') {
      this.turnToward(dirToPlayer, dt);

      // Type-specific supernatural AI abilities
      if (this.specialCooldown <= 0 && dist < 17) {
        if ((this.type === 'shadow_ghost' || this.type === 'soul_reaper') && dist > 4.5) {
          this.vfx.spawnAfterimage(this.position, this.rotationY);
          const blinkDist = Math.min(4.8, dist - 2.1);
          this.position.addScaledVector(dirToPlayer, blinkDist);
          this.audio.playEnemyScream(this.position, true);
          this.specialCooldown = this.isBoss ? 4.2 : 6.5;
        } else if (this.type === 'screamer' && dist < 6.5) {
          this.vfx.spawnShockwave(this.position, '#e879f9', 6.5);
          this.audio.playEnemyScream(this.position, true);
          onHitPlayer(Math.round(this.damage * 0.7), dirToPlayer, 2.2);
          this.specialCooldown = 5.5;
        } else if (this.type === 'blood_wraith' || this.isBoss) {
          const origin = this.position.clone().add(new THREE.Vector3(0, 1.4, 0));
          const aim = playerPos.clone().add(new THREE.Vector3(0, 1.0, 0)).sub(origin).normalize();
          const count = this.isFinalBoss && this.bossPhase >= 2 ? 3 : 1;
          for (let i = 0; i < count; i++) {
            const spread = count === 1 ? 0 : (i - 1) * 0.22;
            const d = aim.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), spread);
            this.vfx.spawnProjectile(origin, d, 16, Math.round(this.damage * 0.8), false, '#ef4444', 0.34);
          }
          this.audio.playEnemyScream(this.position, false);
          this.specialCooldown = this.isBoss ? (this.bossPhase >= 2 ? 3.2 : 4.6) : 5.5;
        }
      }

      if (dist <= this.attackRange && this.attackCooldown <= 0) {
        this.state = 'attack';
        this.attackAnimTimer = 0.55;
        this.attackHitDone = false;
        this.attackCooldown = this.isBoss ? (this.bossPhase >= 2 ? 0.9 : 1.25) : 1.45;
        this.model.playAnim('attack', 0.06);
        this.velocity.x *= 0.2;
        this.velocity.z *= 0.2;
      } else if (dist > this.attackRange * 0.9) {
        // Approach + subtle circling strafe when mid-range
        const strafe = dist < 7 ? new THREE.Vector3(-dirToPlayer.z, 0, dirToPlayer.x).multiplyScalar(this.strafeSign * 0.35) : new THREE.Vector3();
        const moveVec = dirToPlayer.clone().add(strafe).normalize();
        const effSpeed = this.slowTimer > 0 ? this.speed * 0.45 : this.speed;
        this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, moveVec.x * effSpeed, dt * 8);
        this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, moveVec.z * effSpeed, dt * 8);
        this.model.playAnim('move', 0.12);
      } else {
        this.velocity.x *= 0.8;
        this.velocity.z *= 0.8;
        this.model.playAnim('idle', 0.15);
      }
    }

    this.applyPhysics(dt, obstacles);
  }

  private turnToward(dir: THREE.Vector3, dt: number): void {
    const targetRot = Math.atan2(dir.x, dir.z);
    let diff = targetRot - this.rotationY;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.rotationY += diff * Math.min(1, dt * 9);
  }

  private applyPhysics(dt: number, obstacles: WorldObstacle[]): void {
    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;
    this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, 0, dt * 4.5);
    this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, 0, dt * 4.5);

    this.position.y = this.terrain.getHeightAt(this.position.x, this.position.z);

    for (const obs of obstacles) {
      const dx = this.position.x - obs.x;
      const dz = this.position.z - obs.z;
      const minD = obs.radius + this.radius;
      const dSq = dx * dx + dz * dz;
      if (dSq < minD * minD && dSq > 0.0001) {
        const d = Math.sqrt(dSq);
        const push = (minD - d) / d;
        this.position.x += dx * push;
        this.position.z += dz * push;
      }
    }

    const maxR = this.terrain.playableRadius;
    const r = Math.hypot(this.position.x, this.position.z);
    if (r > maxR) {
      this.position.x = (this.position.x / r) * maxR;
      this.position.z = (this.position.z / r) * maxR;
    }

    this.model.root.position.copy(this.position);
    this.model.root.rotation.y = this.rotationY;
  }

  public dispose(): void {
    this.scene.remove(this.model.root);
    this.model.dispose();
  }
}
