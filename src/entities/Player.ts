import * as THREE from 'three';
import { WarriorModel, WarriorAnimName } from './WarriorModel';
import { Terrain } from '../world/Terrain';
import { WorldObstacle } from '../world/ForestEnvironment';
import { FIST_MAP, POWER_MAP } from '../data/powers';
import { WEAPON_MAP } from '../data/weapons';
import { FistId, PowerId, WeaponId } from '../types/game';
import { VFXManager } from '../combat/VFXManager';
import { AudioManager } from '../audio/AudioManager';

export interface AttackEvent {
  origin: THREE.Vector3;
  forward: THREE.Vector3;
  range: number;
  coneDot: number;
  damage: number;
  knockback: number;
  isHeavy: boolean;
  powerTag?: PowerId;
  fistTag?: FistId;
  weaponTag?: WeaponId;
  stunDuration?: number;
  color: string;
}

export interface PowerCallbacks {
  onAreaDamage: (
    origin: THREE.Vector3,
    radius: number,
    damage: number,
    knockback: number,
    power: PowerId,
    stun?: number,
    slow?: number,
    pullIn?: boolean
  ) => void;
  onTargetedStrike: (damage: number, power: PowerId, stun?: number) => THREE.Vector3 | null;
}

export class Player {
  public model: WarriorModel;
  public position = new THREE.Vector3(0, 0, 8);
  public velocity = new THREE.Vector3();
  public rotationY = Math.PI; // facing toward forest center / moon

  public maxHp = 100;
  public hp = 100;
  public maxEnergy = 100;
  public energy = 100;
  public isDead = false;

  public isGrounded = true;
  public isBlocking = false;
  public isDodging = false;
  public invulnTimer = 0;

  // Combat state
  private attackTimer = 0;
  private attackDuration = 0;
  private attackHitTriggered = false;
  private pendingAttackType: 'leftPunch' | 'rightPunch' | 'heavyPunch' | 'frontKick' | 'roundhouseKick' | null = null;
  private comboStep = 0;
  private comboResetTimer = 0;
  private hitStunTimer = 0;

  // Powers, Fists & Weapons
  public selectedPower: PowerId = 'flame_punch';
  public equippedFist: FistId | null = null;
  public activeWeapon: WeaponId = 'katana';
  public shotgunAmmo = 6;
  public shotgunReserve = 12;
  public cooldowns: Record<PowerId, number> = {
    flame_punch: 0,
    lightning_kick: 0,
    inferno_blast: 0,
    ice_storm: 0,
    thunder_strike: 0,
    spirit_beam: 0,
    soul_explosion: 0,
    energy_wave: 0,
    dark_nova: 0,
    meteor_impact: 0,
    teleport_dash: 0,
    shadow_step: 0,
    energy_shield: 0,
    time_freeze: 0,
    spirit_healing: 0,
    super_strength: 0,
    blood_rage: 0,
    lightning_speed: 0,
    gravity_crush: 0,
    blood_moon_ultimate: 0
  };
  public flamePunchTimer = 0;
  public superStrengthTimer = 0;
  public energyShieldTimer = 0;
  public bloodMoonTimer = 0;
  public bloodRageTimer = 0;
  public lightningSpeedTimer = 0;
  public lightningKickTimer = 0;
  public slowTimer = 0;

  // Telemetry
  public damageReceived = 0;
  public successfulDodges = 0;
  public successfulBlocks = 0;
  public powersUsed = 0;
  public bestCombo = 0;

  public comboHits = 0;
  public comboDisplayTimer = 0;

  constructor(
    scene: THREE.Scene,
    private terrain: Terrain,
    private vfx: VFXManager,
    private audio: AudioManager
  ) {
    this.model = new WarriorModel();
    this.reset();
    scene.add(this.model.root);
  }

  public reset(): void {
    this.hp = this.maxHp;
    this.energy = this.maxEnergy;
    this.isDead = false;
    this.position.set(0, this.terrain.getHeightAt(0, 8), 8);
    this.velocity.set(0, 0, 0);
    this.rotationY = Math.PI;
    this.isGrounded = true;
    this.isBlocking = false;
    this.isDodging = false;
    this.invulnTimer = 1.6; // Spawn protection so health always starts at 100/100
    this.attackTimer = 0;
    this.pendingAttackType = null;
    this.comboStep = 0;
    this.hitStunTimer = 0;
    this.flamePunchTimer = 0;
    this.superStrengthTimer = 0;
    this.energyShieldTimer = 0;
    this.bloodMoonTimer = 0;
    this.bloodRageTimer = 0;
    this.lightningSpeedTimer = 0;
    this.lightningKickTimer = 0;
    this.slowTimer = 0;
    this.comboHits = 0;
    this.damageReceived = 0;
    this.successfulDodges = 0;
    this.successfulBlocks = 0;
    this.powersUsed = 0;
    this.bestCombo = 0;
    for (const k of Object.keys(this.cooldowns) as PowerId[]) {
      this.cooldowns[k] = 0;
    }
    this.model.flameFistL.visible = false;
    this.model.flameFistR.visible = false;
    this.model.lightningLegR.visible = false;
    this.model.energyShieldMesh.visible = false;
    this.model.strengthAuraMesh.visible = false;
    this.model.bloodMoonAuraMesh.visible = false;
    this.model.setEquippedFist(this.equippedFist);
    this.model.setEquippedWeapon(this.activeWeapon);
    this.model.playAnim('idle', 0.05);
    this.syncTransform();
  }

  public setFist(fist: FistId | null): void {
    this.equippedFist = fist;
    this.model.setEquippedFist(fist);
  }

  public setWeapon(weapon: WeaponId): void {
    this.activeWeapon = weapon;
    this.model.setEquippedWeapon(weapon);
  }

  public getForward(): THREE.Vector3 {
    return new THREE.Vector3(Math.sin(this.rotationY), 0, Math.cos(this.rotationY)).normalize();
  }

  public triggerPunch(cameraYaw: number, onAmmoEmpty?: () => void): void {
    if (this.isDead || this.isDodging || this.hitStunTimer > 0) return;
    if (this.attackTimer > 0.08) return;

    this.rotationY = cameraYaw + Math.PI;
    const wDef = WEAPON_MAP[this.activeWeapon];

    // Compact Shotgun (Level 6 firearm) — limited ammo!
    if (wDef?.isFirearm) {
      if (this.shotgunAmmo <= 0) {
        if (this.shotgunReserve > 0) {
          const reload = Math.min(wDef.maxMag ?? 6, this.shotgunReserve);
          this.shotgunAmmo += reload;
          this.shotgunReserve -= reload;
        } else {
          onAmmoEmpty?.();
          return;
        }
      }
      this.shotgunAmmo--;
      this.startAttack('heavyPunch', 0.42);
      const fwd = this.getForward();
      const origin = this.position.clone().add(new THREE.Vector3(0, 1.35, 0)).addScaledVector(fwd, 0.85);
      for (let i = -2; i <= 2; i++) {
        const pelletDir = fwd.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), i * 0.09);
        this.vfx.spawnProjectile(origin, pelletDir, 34, Math.round(wDef.damage * 0.42), true, '#fb923c', 0.16);
      }
      this.vfx.spawnHitSparks(origin, '#fbbf24', 10);
      this.audio.playPowerSound('explosion');
      if (this.shotgunAmmo <= 0 && this.shotgunReserve <= 0) {
        onAmmoEmpty?.();
      }
      return;
    }

    this.comboResetTimer = 1.1;
    const speedScale = 1 / (wDef?.speedMult ?? 1);

    // Distinct weapon attack cadence & animation selection
    if (this.activeWeapon === 'battle_axe' || this.activeWeapon === 'war_hammer') {
      this.startAttack('heavyPunch', 0.52 * speedScale);
      this.comboStep = (this.comboStep + 1) % 2;
    } else if (this.activeWeapon === 'spear') {
      this.startAttack(this.comboStep % 2 === 0 ? 'rightPunch' : 'heavyPunch', 0.38 * speedScale);
      this.comboStep = (this.comboStep + 1) % 2;
    } else if (this.activeWeapon === 'scythe' || this.activeWeapon === 'blood_moon_blade') {
      this.startAttack(this.comboStep === 2 ? 'heavyPunch' : 'rightPunch', 0.44 * speedScale);
      this.comboStep = (this.comboStep + 1) % 3;
    } else if (this.comboStep === 0) {
      this.startAttack('leftPunch', 0.34 * speedScale);
      this.comboStep = 1;
    } else if (this.comboStep === 1) {
      this.startAttack('rightPunch', 0.36 * speedScale);
      this.comboStep = 2;
    } else {
      this.startAttack('heavyPunch', 0.5 * speedScale);
      this.comboStep = 0;
    }
  }

  public triggerKick(cameraYaw: number): void {
    if (this.isDead || this.isDodging || this.hitStunTimer > 0) return;
    if (this.attackTimer > 0.08) return;

    this.rotationY = cameraYaw + Math.PI;
    if (this.comboStep >= 1) {
      // Punch -> Kick roundhouse finisher combo!
      this.startAttack('roundhouseKick', 0.56);
      this.comboStep = 0;
    } else {
      this.startAttack('frontKick', 0.44);
      this.comboStep = 1;
      this.comboResetTimer = 1.0;
    }
  }

  private startAttack(type: 'leftPunch' | 'rightPunch' | 'heavyPunch' | 'frontKick' | 'roundhouseKick', duration: number): void {
    this.pendingAttackType = type;
    this.attackDuration = duration;
    this.attackTimer = duration;
    this.attackHitTriggered = false;
    this.isBlocking = false;
    this.model.playAnim(type, 0.05);

    // Jump attack downward slam boost
    if (!this.isGrounded && this.velocity.y < 2) {
      this.velocity.y = -11;
    }
  }

  public triggerJump(): void {
    if (this.isDead || !this.isGrounded || this.isDodging) return;
    this.velocity.y = 9.2;
    this.isGrounded = false;
    this.model.playAnim('jump', 0.08);
  }

  public triggerDodge(moveDir: THREE.Vector3, cameraYaw: number): void {
    if (this.isDead || this.isDodging || this.hitStunTimer > 0) return;
    this.isDodging = true;
    this.invulnTimer = 0.42;
    this.attackTimer = 0;
    this.pendingAttackType = null;

    const dir = moveDir.lengthSq() > 0.01 ? moveDir.clone().normalize() : this.getForward();
    this.rotationY = Math.atan2(dir.x, dir.z);
    this.velocity.x = dir.x * 13.5;
    this.velocity.z = dir.z * 13.5;
    this.model.playAnim('dodge', 0.05);
    this.audio.playPowerSound('dash');
  }

  public triggerPower(unlocked: PowerId[], cameraYaw: number, cb: PowerCallbacks): boolean {
    if (this.isDead || this.hitStunTimer > 0) return false;
    if (!unlocked.includes(this.selectedPower)) return false;
    if (this.cooldowns[this.selectedPower] > 0) return false;

    const def = POWER_MAP[this.selectedPower];
    if (this.energy < def.energyCost) return false;

    this.energy -= def.energyCost;
    this.cooldowns[this.selectedPower] = def.cooldown;
    this.powersUsed++;
    this.rotationY = cameraYaw + Math.PI;
    this.model.playAnim('castPower', 0.06);
    const fwd = this.getForward();

    switch (this.selectedPower) {
      case 'flame_punch': {
        this.flamePunchTimer = 8.0;
        this.audio.playPowerSound('fire');
        this.vfx.spawnHitSparks(this.position.clone().add(new THREE.Vector3(0, 1.2, 0)), '#ff5722', 14);
        break;
      }
      case 'lightning_kick': {
        this.lightningKickTimer = 0.6;
        this.startAttack('roundhouseKick', 0.56);
        this.audio.playPowerSound('lightning');
        const strikePos = this.position.clone().addScaledVector(fwd, 2.2);
        this.vfx.spawnLightningBolt(strikePos, '#38bdf8');
        this.vfx.spawnShockwave(strikePos, '#38bdf8', 5.5);
        cb.onAreaDamage(strikePos, 4.6, 54, 12, 'lightning_kick', 1.4);
        break;
      }
      case 'inferno_blast': {
        this.audio.playPowerSound('explosion');
        this.vfx.spawnExplosion(this.position.clone().add(new THREE.Vector3(0, 1, 0)), '#fb923c', 8.5);
        cb.onAreaDamage(this.position, 8.2, 68, 14, 'inferno_blast', 0.6);
        break;
      }
      case 'ice_storm': {
        this.audio.playPowerSound('shield');
        this.vfx.spawnShockwave(this.position, '#67e8f9', 9.0);
        this.vfx.spawnHitSparks(this.position.clone().add(new THREE.Vector3(0, 1.4, 0)), '#a5f3fc', 18);
        cb.onAreaDamage(this.position, 9.0, 48, 6, 'ice_storm', 0.5, 4.0);
        break;
      }
      case 'thunder_strike': {
        this.audio.playPowerSound('lightning');
        const hitPos = cb.onTargetedStrike(88, 'thunder_strike', 2.0);
        if (hitPos) {
          this.vfx.spawnLightningBolt(hitPos, '#60a5fa');
          this.vfx.spawnShockwave(hitPos, '#60a5fa', 4.5);
        } else {
          const fallback = this.position.clone().addScaledVector(fwd, 4.5);
          this.vfx.spawnLightningBolt(fallback, '#60a5fa');
        }
        break;
      }
      case 'spirit_beam': {
        this.audio.playPowerSound('fire');
        const origin = this.position.clone().add(new THREE.Vector3(0, 1.35, 0)).addScaledVector(fwd, 0.9);
        this.vfx.spawnProjectile(origin, fwd, 28, 70, true, '#2dd4bf', 0.36);
        break;
      }
      case 'soul_explosion': {
        this.audio.playPowerSound('explosion');
        this.vfx.spawnExplosion(this.position.clone().add(new THREE.Vector3(0, 1, 0)), '#c084fc', 10);
        cb.onAreaDamage(this.position, 9.5, 85, 17, 'soul_explosion', 1.1);
        break;
      }
      case 'energy_wave': {
        this.audio.playPowerSound('dash');
        const origin = this.position.clone().add(new THREE.Vector3(0, 1.15, 0)).addScaledVector(fwd, 1.0);
        for (let i = -1; i <= 1; i++) {
          const dir = fwd.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), i * 0.2);
          this.vfx.spawnProjectile(origin, dir, 22, 46, true, '#34d399', 0.35);
        }
        break;
      }
      case 'dark_nova': {
        this.audio.playPowerSound('explosion');
        this.vfx.spawnExplosion(this.position.clone().add(new THREE.Vector3(0, 1, 0)), '#9333ea', 11.5);
        cb.onAreaDamage(this.position, 11.0, 105, 18, 'dark_nova', 1.4);
        break;
      }
      case 'meteor_impact': {
        this.audio.playPowerSound('explosion');
        const impactPos = this.position.clone().addScaledVector(fwd, 4.5);
        this.vfx.spawnExplosion(impactPos, '#f43f5e', 10.5);
        this.vfx.spawnLightningBolt(impactPos, '#fb7185');
        cb.onAreaDamage(impactPos, 8.5, 125, 20, 'meteor_impact', 1.6);
        break;
      }
      case 'teleport_dash': {
        this.audio.playPowerSound('dash');
        this.vfx.spawnAfterimage(this.position, this.rotationY);
        this.invulnTimer = 0.6;
        this.position.addScaledVector(fwd, 7.5);
        this.vfx.spawnHitSparks(this.position.clone().add(new THREE.Vector3(0, 1.0, 0)), '#a855f7', 14);
        break;
      }
      case 'shadow_step': {
        this.audio.playPowerSound('dash');
        this.vfx.spawnAfterimage(this.position, this.rotationY);
        const enemyPos = cb.onTargetedStrike(35, 'shadow_step', 0.8);
        if (enemyPos) {
          const behind = enemyPos.clone().sub(this.position).setY(0).normalize();
          this.position.copy(enemyPos).addScaledVector(behind, 1.8);
          this.rotationY = Math.atan2(-behind.x, -behind.z);
        } else {
          this.position.addScaledVector(fwd, 5.5);
        }
        this.invulnTimer = 0.5;
        this.vfx.spawnHitSparks(this.position.clone().add(new THREE.Vector3(0, 1.0, 0)), '#6366f1', 12);
        break;
      }
      case 'energy_shield': {
        this.energyShieldTimer = 8.0;
        this.audio.playPowerSound('shield');
        break;
      }
      case 'time_freeze': {
        this.audio.playPowerSound('shield');
        this.vfx.spawnShockwave(this.position, '#a5f3fc', 12);
        cb.onAreaDamage(this.position, 13.0, 15, 0, 'time_freeze', 3.5);
        break;
      }
      case 'spirit_healing': {
        this.audio.playPowerSound('shield');
        this.hp = Math.min(this.maxHp, this.hp + 35);
        this.vfx.spawnHitSparks(this.position.clone().add(new THREE.Vector3(0, 1.1, 0)), '#4ade80', 16);
        break;
      }
      case 'super_strength': {
        this.superStrengthTimer = 10.0;
        this.audio.playPowerSound('explosion');
        this.vfx.spawnShockwave(this.position, '#ef4444', 5);
        break;
      }
      case 'blood_rage': {
        this.bloodRageTimer = 9.0;
        this.audio.playPowerSound('explosion');
        this.vfx.spawnShockwave(this.position, '#dc2626', 6);
        break;
      }
      case 'lightning_speed': {
        this.lightningSpeedTimer = 9.0;
        this.audio.playPowerSound('lightning');
        this.vfx.spawnHitSparks(this.position.clone().add(new THREE.Vector3(0, 1.0, 0)), '#fde047', 14);
        break;
      }
      case 'gravity_crush': {
        this.audio.playPowerSound('explosion');
        const center = this.position.clone().addScaledVector(fwd, 4.0);
        this.vfx.spawnExplosion(center, '#8b5cf6', 8.0);
        cb.onAreaDamage(center, 11.0, 78, 12, 'gravity_crush', 1.2, 0, true);
        break;
      }
      case 'blood_moon_ultimate': {
        this.audio.playPowerSound('explosion');
        this.audio.playPowerSound('lightning');
        this.bloodMoonTimer = 10.0;
        this.flamePunchTimer = 10.0;
        this.superStrengthTimer = 10.0;
        this.vfx.spawnExplosion(this.position.clone().add(new THREE.Vector3(0, 1.2, 0)), '#ff1e2d', 13);
        cb.onAreaDamage(this.position, 12.5, 145, 22, 'blood_moon_ultimate', 1.8);
        for (let i = -1; i <= 1; i++) {
          const spreadDir = fwd.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), i * 0.25);
          const origin = this.position.clone().add(new THREE.Vector3(0, 1.4, 0));
          this.vfx.spawnProjectile(origin, spreadDir, 26, 75, true, '#ff1e2d', 0.42);
        }
        break;
      }
    }

    return true;
  }

  public takeDamage(amount: number): { actualDamage: number; blocked: boolean; dodged: boolean } {
    if (this.isDead) return { actualDamage: 0, blocked: false, dodged: false };
    if (this.isDodging) {
      this.successfulDodges++;
      return { actualDamage: 0, blocked: false, dodged: true };
    }
    if (this.invulnTimer > 0) return { actualDamage: 0, blocked: false, dodged: false };

    let dmg = amount;
    let blocked = false;
    if (this.isBlocking) {
      dmg *= 0.25;
      blocked = true;
      this.successfulBlocks++;
    }
    if (this.energyShieldTimer > 0) {
      dmg *= 0.3;
    }

    const finalDmg = Math.max(1, Math.round(dmg));
    this.hp = Math.max(0, this.hp - finalDmg);
    this.damageReceived += finalDmg;
    this.invulnTimer = 0.55;
    this.audio.playPlayerHit();

    if (this.hp <= 0) {
      this.isDead = true;
      this.model.playAnim('death', 0.1);
    } else if (!blocked && this.attackTimer <= 0) {
      this.hitStunTimer = 0.28;
      this.model.playAnim('hit', 0.05);
    }

    return { actualDamage: finalDmg, blocked, dodged: false };
  }

  public update(
    dt: number,
    elapsed: number,
    moveInput: THREE.Vector2,
    isRunning: boolean,
    isBlockingInput: boolean,
    cameraYaw: number,
    obstacles: WorldObstacle[]
  ): AttackEvent | null {
    // Cooldowns & Buffs
    for (const k of Object.keys(this.cooldowns) as PowerId[]) {
      if (this.cooldowns[k] > 0) this.cooldowns[k] = Math.max(0, this.cooldowns[k] - dt);
    }
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.hitStunTimer > 0) this.hitStunTimer = Math.max(0, this.hitStunTimer - dt);
    if (this.comboResetTimer > 0) {
      this.comboResetTimer -= dt;
      if (this.comboResetTimer <= 0) this.comboStep = 0;
    }
    if (this.comboDisplayTimer > 0) {
      this.comboDisplayTimer -= dt;
      if (this.comboDisplayTimer <= 0) this.comboHits = 0;
    }

    this.flamePunchTimer = Math.max(0, this.flamePunchTimer - dt);
    this.superStrengthTimer = Math.max(0, this.superStrengthTimer - dt);
    this.energyShieldTimer = Math.max(0, this.energyShieldTimer - dt);
    this.bloodMoonTimer = Math.max(0, this.bloodMoonTimer - dt);
    this.bloodRageTimer = Math.max(0, this.bloodRageTimer - dt);
    this.lightningSpeedTimer = Math.max(0, this.lightningSpeedTimer - dt);
    this.lightningKickTimer = Math.max(0, this.lightningKickTimer - dt);
    this.slowTimer = Math.max(0, this.slowTimer - dt);

    this.model.flameFistL.visible = this.flamePunchTimer > 0;
    this.model.flameFistR.visible = this.flamePunchTimer > 0;
    this.model.lightningLegR.visible = this.lightningKickTimer > 0;
    this.model.energyShieldMesh.visible = this.energyShieldTimer > 0;
    this.model.strengthAuraMesh.visible = this.superStrengthTimer > 0 || this.bloodRageTimer > 0;
    this.model.bloodMoonAuraMesh.visible = this.bloodMoonTimer > 0;

    // Energy regeneration
    if (!this.isDead) {
      const regenMult = this.lightningSpeedTimer > 0 ? 1.65 : 1.0;
      this.energy = Math.min(this.maxEnergy, this.energy + dt * 7.5 * regenMult);
    }

    let emittedAttack: AttackEvent | null = null;

    if (!this.isDead) {
      // Attack hit window
      if (this.attackTimer > 0) {
        this.attackTimer -= dt;
        const progress = 1 - this.attackTimer / this.attackDuration;
        if (!this.attackHitTriggered && progress >= 0.42 && this.pendingAttackType) {
          this.attackHitTriggered = true;
          emittedAttack = this.buildAttackEvent(this.pendingAttackType);
        }
        if (this.attackTimer <= 0) {
          this.pendingAttackType = null;
        }
      }

      // Blocking
      this.isBlocking = isBlockingInput && this.attackTimer <= 0 && !this.isDodging && this.isGrounded;

      // Movement
      const camForward = new THREE.Vector3(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
      const camRight = new THREE.Vector3(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw));
      const moveDir = new THREE.Vector3()
        .addScaledVector(camForward, moveInput.y)
        .addScaledVector(camRight, moveInput.x);

      if (this.isDodging) {
        if (this.invulnTimer <= 0.05) this.isDodging = false;
      } else if (this.hitStunTimer <= 0) {
        const bmBoost = this.bloodMoonTimer > 0 ? 1.32 : 1.0;
        const speedBoost = this.lightningSpeedTimer > 0 ? 1.4 : 1.0;
        const slowFactor = this.slowTimer > 0 ? 0.7 : 1.0;
        const speed = (this.isBlocking ? 2.4 : isRunning ? 8.6 : 5.2) * bmBoost * speedBoost * slowFactor;
        if (moveDir.lengthSq() > 0.01 && this.attackTimer <= 0.05) {
          moveDir.normalize();
          this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, moveDir.x * speed, dt * 12);
          this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, moveDir.z * speed, dt * 12);
          const targetRot = Math.atan2(moveDir.x, moveDir.z);
          let diff = targetRot - this.rotationY;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          this.rotationY += diff * Math.min(1, dt * 12);
        } else {
          this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, 0, dt * 10);
          this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, 0, dt * 10);
        }
      }

      // Gravity & Grounding
      this.velocity.y -= 24 * dt;
      this.position.addScaledVector(this.velocity, dt);

      const groundY = this.terrain.getHeightAt(this.position.x, this.position.z);
      if (this.position.y <= groundY) {
        this.position.y = groundY;
        this.velocity.y = 0;
        this.isGrounded = true;
      } else {
        this.isGrounded = false;
      }

      // Obstacle collisions & arena bounds
      for (const obs of obstacles) {
        const dx = this.position.x - obs.x;
        const dz = this.position.z - obs.z;
        const minDist = obs.radius + 0.45;
        const distSq = dx * dx + dz * dz;
        if (distSq < minDist * minDist && distSq > 0.0001) {
          const dist = Math.sqrt(distSq);
          const push = (minDist - dist) / dist;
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

      // Locomotion animation selection
      if (this.attackTimer <= 0 && !this.isDodging && this.hitStunTimer <= 0) {
        let nextAnim: WarriorAnimName = 'idle';
        if (!this.isGrounded) {
          nextAnim = 'jump';
        } else if (this.isBlocking) {
          nextAnim = 'block';
        } else {
          const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
          if (horizSpeed > 6.2) {
            nextAnim = 'run';
            this.audio.playFootstep(true);
          } else if (horizSpeed > 0.6) {
            nextAnim = 'walk';
            this.audio.playFootstep(false);
          }
        }
        this.model.playAnim(nextAnim, 0.12);
      }
    }

    this.syncTransform();
    this.model.update(dt, elapsed);
    return emittedAttack;
  }

  private buildAttackEvent(type: 'leftPunch' | 'rightPunch' | 'heavyPunch' | 'frontKick' | 'roundhouseKick'): AttackEvent {
    const isKick = type === 'frontKick' || type === 'roundhouseKick';
    const isHeavy = type === 'heavyPunch' || type === 'roundhouseKick';
    const wDef = WEAPON_MAP[this.activeWeapon];
    if (wDef?.isFirearm && !isKick) {
      // Firearm damage is handled by buckshot pellets in triggerPunch
      return {
        origin: this.position.clone(),
        forward: this.getForward(),
        range: 0,
        coneDot: 1,
        damage: 0,
        knockback: 0,
        isHeavy: false,
        color: '#fb923c'
      };
    }

    const baseWeaponDmg = wDef ? wDef.damage : 22;
    const baseDmg = isKick
      ? type === 'frontKick'
        ? 26
        : 38
      : type === 'leftPunch'
        ? baseWeaponDmg * 0.85
        : type === 'rightPunch'
          ? baseWeaponDmg
          : baseWeaponDmg * 1.45;

    let dmg = baseDmg;
    let knockback = isHeavy ? (wDef?.knockback ?? 8) * 1.35 : wDef?.knockback ?? 4.2;
    let color = wDef?.color ?? '#fbbf24';
    let powerTag: PowerId | undefined;
    let fistTag: FistId | undefined;
    let stunDuration = 0;

    if (!isKick && this.equippedFist) {
      const fDef = FIST_MAP[this.equippedFist];
      dmg *= 1 + fDef.damageBonus;
      knockback *= fDef.knockbackBonus;
      color = fDef.color;
      fistTag = this.equippedFist;
      if (this.equippedFist === 'thunder_fist' && isHeavy) stunDuration = 0.85;
      if (this.equippedFist === 'blood_moon_fist' && isHeavy) {
        this.vfx.spawnShockwave(this.position, '#ff1e2d', 5.0);
      }
    }

    if (this.activeWeapon === 'blood_moon_blade' && isHeavy && !isKick) {
      this.vfx.spawnShockwave(this.position, '#ff1e2d', 5.5);
    }

    if (!isKick && this.flamePunchTimer > 0) {
      dmg *= 1.6;
      color = '#ff5722';
      powerTag = 'flame_punch';
    }
    if (this.superStrengthTimer > 0) {
      dmg *= 1.75;
      knockback *= 1.5;
      powerTag = powerTag ?? 'super_strength';
    }
    if (this.bloodRageTimer > 0) {
      dmg *= 1.9;
      color = '#dc2626';
      powerTag = powerTag ?? 'blood_rage';
    }

    if (isKick) this.audio.playKick(isHeavy);
    else this.audio.playPunch(isHeavy);

    const fwd = this.getForward();
    const origin = this.position.clone().add(new THREE.Vector3(0, 1.15, 0));
    return {
      origin,
      forward: fwd,
      range: isKick ? 3.2 : wDef?.range ?? 2.9,
      coneDot: isKick ? 0.25 : wDef?.coneDot ?? 0.25,
      damage: Math.round(dmg),
      knockback,
      isHeavy,
      powerTag,
      fistTag,
      weaponTag: isKick ? undefined : this.activeWeapon,
      stunDuration,
      color
    };
  }

  private syncTransform(): void {
    this.model.root.position.copy(this.position);
    this.model.root.rotation.y = this.rotationY;
  }

  public dispose(): void {
    this.model.dispose();
  }
}
