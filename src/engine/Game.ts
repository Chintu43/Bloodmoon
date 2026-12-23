import * as THREE from 'three';
import { LEVELS } from '../data/levels';
import { POWERS } from '../data/powers';
import { modelCache } from '../assets/ModelLoader';
import { AudioManager } from '../audio/AudioManager';
import { Terrain } from '../world/Terrain';
import { ForestEnvironment } from '../world/ForestEnvironment';
import { VFXManager } from '../combat/VFXManager';
import { evaluateAndGrantRewards, isPlayWithFriendsUnlocked, reconcileProgression } from '../combat/Progression';
import { CoopClient, CoopEnemyInit, CoopPlayerInit } from '../net/CoopClient';
import { Player } from '../entities/Player';
import { WarriorModel, WarriorAnimName } from '../entities/WarriorModel';
import { Enemy } from '../entities/Enemy';
import { UIManager } from '../ui/UIManager';
import { CombatTelemetry, FistId, GraphicsQuality, PowerId, SaveData, WeaponId } from '../types/game';

const SAVE_KEY = 'blood_moon_ghost_warriors_save_v1';

export class Game {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private audio = new AudioManager();
  private terrain: Terrain;
  private forest: ForestEnvironment;
  private vfx: VFXManager;
  private player: Player;
  private ui: UIManager;

  private saveData: SaveData;
  private enemies: Enemy[] = [];
  private activeBoss: Enemy | null = null;

  // Co-Op Multiplayer state
  private coopClient: CoopClient;
  private isCoopMode = false;
  private coopSlot: 1 | 2 = 1;
  private coopEnemiesById = new Map<string, Enemy>();
  private coopTotalGhosts = 0;
  private coopGhostsDefeated = 0;
  private remoteWarrior: WarriorModel | null = null;
  private remotePos = new THREE.Vector3(3, 0, 8);
  private remoteRotY = Math.PI;
  private remoteHp = 100;
  private remoteWeapon: WeaponId = 'katana';
  private remoteDead = false;
  private coopSyncAccum = 0;

  private gameState: 'menu' | 'playing' | 'paused' | 'ended' = 'menu';
  private currentLevelIdx = 0;
  private currentWaveIdx = 0;
  private bossSpawned = false;
  private enemiesDefeatedInLevel = 0;
  private attacksLanded = 0;
  private attacksMissed = 0;
  private levelTime = 0;
  private totalTime = 0;
  private cameraShake = 0;

  // Camera orbit
  private camYaw = 0;
  private camPitch = 0.34;
  private camPosCurrent = new THREE.Vector3(0, 5, 14);
  private camLookCurrent = new THREE.Vector3(0, 1.5, 0);

  // Input state
  private keys = new Set<string>();
  private isDraggingCamera = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private mobileBlockHeld = false;
  private lastFrameTime = performance.now();

  constructor() {
    this.saveData = this.loadSave();

    const container = document.getElementById('game-container')!;
    this.renderer = new THREE.WebGLRenderer({ antialias: this.saveData.graphics !== 'low', powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.45;
    this.applyQualityToRenderer(this.saveData.graphics);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.2, 240);

    this.terrain = new Terrain();
    this.scene.add(this.terrain.mesh);

    this.forest = new ForestEnvironment(this.scene, this.terrain, this.saveData.graphics);
    this.vfx = new VFXManager(this.scene);
    void modelCache.preloadAll();
    this.player = new Player(this.scene, this.terrain, this.vfx, this.audio);

    this.coopClient = new CoopClient((msg) => this.handleCoopMessage(msg));

    this.ui = new UIManager(this.saveData, {
      onPlayCampaign: () => this.startLevel(this.saveData.highestUnlockedLevel),
      onStartLevel: (lvl) => this.startLevel(lvl),
      onRestartLevel: () => this.startLevel(this.currentLevelIdx + 1),
      onNextLevel: () => this.startLevel(Math.min(10, this.currentLevelIdx + 2)),
      onPauseToggle: () => this.togglePause(),
      onQuitToMenu: () => this.quitToMenu(),
      onSelectPower: (p) => {
        this.saveData.equippedPower = p;
        this.player.selectedPower = p;
        this.saveProgress();
        this.ui.rebuildPowerHotbar(this.player);
      },
      onEquipFist: (fist) => {
        this.saveData.equippedFist = fist;
        this.player.setFist(fist);
        this.saveProgress();
      },
      onSwitchWeapon: () => this.cycleWeapon(),
      onEquipQuickSlot: (slotIdx) => this.equipQuickSlot(slotIdx),
      onSelectWeapon: (weaponId) => this.selectWeaponAndSlot(weaponId),
      onWeaponsChanged: () => {
        this.player.setWeapon(this.saveData.activeWeapon);
        this.ui.refreshMobileWeaponBar();
        this.saveProgress();
      },
      onCreateRoom: (lvl) => this.createCoopRoom(lvl),
      onJoinRoom: (code) => this.joinCoopRoom(code),
      onCancelRoom: () => {
        this.coopClient.send({ type: 'cancel_room' });
        this.coopClient.disconnect();
        this.ui.showScreen('coopMenu');
      },
      onCoopRevive: () => {
        this.coopClient.send({ type: 'revive_player' });
      },
      onCoopRetry: () => {
        this.coopClient.send({ type: 'coop_retry' });
      },
      onSettingsChanged: (newSave) => {
        this.saveData = newSave;
        this.saveProgress();
        this.audio.applySettings(newSave.audio);
        this.applyQualityToRenderer(newSave.graphics);
        this.forest.applyShadowQuality(newSave.graphics);
      },
      onMobileAction: (act) => this.handleMobileAction(act)
    });

    this.bindInputs();
    this.ui.showScreen('menu');
    requestAnimationFrame((t) => this.loop(t));
  }

  private loadSave(): SaveData {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SaveData>;
        const validPowerIds = new Set(POWERS.map((p) => p.id));
        const unlockedPowers = (parsed.unlockedPowers || []).filter((id) => validPowerIds.has(id));
        if (unlockedPowers.length === 0) unlockedPowers.push('flame_punch');
        const equippedPower = parsed.equippedPower && unlockedPowers.includes(parsed.equippedPower)
          ? parsed.equippedPower
          : unlockedPowers[0];
        const highestUnlockedLevel = Math.max(1, Math.min(10, parsed.highestUnlockedLevel || 1));
        const completedLevels = Array.isArray(parsed.completedLevels) ? parsed.completedLevels : [];

        const migrated: SaveData = {
          highestUnlockedLevel,
          completedLevels,
          unlockedPowers,
          equippedPower,
          unlockedFists: Array.isArray(parsed.unlockedFists) ? parsed.unlockedFists : [],
          equippedFist: parsed.equippedFist ?? null,
          unlockedWeapons: Array.isArray(parsed.unlockedWeapons) ? (parsed.unlockedWeapons as WeaponId[]) : ['katana'],
          equippedWeapons: Array.isArray(parsed.equippedWeapons) ? (parsed.equippedWeapons as WeaponId[]) : ['katana'],
          activeWeapon: (parsed.activeWeapon as WeaponId) || 'katana',
          shotgunAmmo: typeof parsed.shotgunAmmo === 'number' ? parsed.shotgunAmmo : 6,
          shotgunReserve: typeof parsed.shotgunReserve === 'number' ? parsed.shotgunReserve : 12,
          bestScore: parsed.bestScore || 0,
          spiritShards: parsed.spiritShards || 0,
          graphics: parsed.graphics || 'medium',
          touchMode: parsed.touchMode || 'auto',
          audio: {
            music: parsed.audio?.music ?? 0.7,
            ambience: parsed.audio?.ambience ?? 0.8,
            sfx: parsed.audio?.sfx ?? 0.9,
            ghostVoices: parsed.audio?.ghostVoices ?? 0.85
          }
        };
        reconcileProgression(migrated);
        return migrated;
      }
    } catch {
      // Ignore storage errors
    }
    return {
      highestUnlockedLevel: 1,
      completedLevels: [],
      unlockedPowers: ['flame_punch'],
      equippedPower: 'flame_punch',
      unlockedFists: [],
      equippedFist: null,
      unlockedWeapons: ['katana'],
      equippedWeapons: ['katana'],
      activeWeapon: 'katana',
      shotgunAmmo: 6,
      shotgunReserve: 12,
      bestScore: 0,
      spiritShards: 0,
      graphics: 'medium',
      touchMode: 'auto',
      audio: { music: 0.7, ambience: 0.8, sfx: 0.9, ghostVoices: 0.85 }
    };
  }

  private saveProgress(): void {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.saveData));
    } catch {
      // Ignore storage errors
    }
  }

  private applyQualityToRenderer(q: GraphicsQuality): void {
    const mobileCap = this.ui?.isMobileDevice() ? 1.25 : 2;
    const dpr =
      q === 'high'
        ? Math.min(window.devicePixelRatio, mobileCap)
        : q === 'medium'
          ? Math.min(window.devicePixelRatio, Math.min(1.35, mobileCap))
          : 1;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  private bindInputs(): void {
    const handleResize = () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.applyQualityToRenderer(this.saveData.graphics);
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', () => {
      window.setTimeout(handleResize, 120);
    });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && (this.gameState === 'playing' || this.gameState === 'paused')) {
        this.togglePause();
        return;
      }
      if (this.gameState !== 'playing') return;

      this.keys.add(e.code);
      if (e.code === 'Space') {
        e.preventDefault();
        this.player.triggerJump();
      } else if (e.code === 'KeyQ') {
        this.player.triggerDodge(this.getMoveWorldDir(), this.camYaw);
      } else if (e.code === 'KeyE') {
        this.activateSelectedPower();
      } else if (e.code === 'KeyR') {
        this.cycleWeapon();
      } else if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') {
        const slotIdx = Number(e.code.replace('Digit', '')) - 1;
        this.equipQuickSlot(slotIdx);
      } else if (e.code === 'Digit4') {
        this.ui.toggleWeaponDrawer();
      } else if (e.code === 'Tab') {
        e.preventDefault();
        this.cyclePower();
      } else if (e.code.startsWith('Digit')) {
        const num = Number(e.code.replace('Digit', ''));
        const idx = num === 0 ? 9 : num - 1;
        const unlockedList = POWERS.filter((p) => this.saveData.unlockedPowers.includes(p.id));
        if (unlockedList[idx]) {
          this.player.selectedPower = unlockedList[idx].id;
          this.saveData.equippedPower = unlockedList[idx].id;
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    const canvas = this.renderer.domElement;
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => {
      if (this.gameState !== 'playing') return;
      this.cycleAllUnlockedWeapons(e.deltaY > 0 ? 1 : -1);
    }, { passive: true });

    canvas.addEventListener('mousedown', (e) => {
      if (this.gameState !== 'playing') return;
      this.audio.init();
      if (document.pointerLockElement !== canvas && !this.ui.isMobileDevice()) {
        try {
          const maybePromise = canvas.requestPointerLock?.() as unknown as Promise<void> | undefined;
          if (maybePromise && typeof maybePromise.catch === 'function') {
            maybePromise.catch(() => {});
          }
        } catch {
          // Ignore pointer lock rejection in embedded webviews
        }
      }
      if (e.button === 0) {
        this.player.triggerPunch(this.camYaw, () => this.autoSwitchFromEmptyFirearm());
        if (this.isCoopMode) {
          this.coopClient.send({ type: 'player_attack', anim: 'leftPunch' });
        }
      } else if (e.button === 2) {
        this.player.triggerKick(this.camYaw);
        if (this.isCoopMode) {
          this.coopClient.send({ type: 'player_attack', anim: 'frontKick' });
        }
      }
      this.isDraggingCamera = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    });

    window.addEventListener('mouseup', () => {
      this.isDraggingCamera = false;
    });

    window.addEventListener('mousemove', (e) => {
      if (this.gameState !== 'playing') return;
      if (document.pointerLockElement === canvas) {
        this.camYaw -= e.movementX * 0.0032;
        this.camPitch = THREE.MathUtils.clamp(this.camPitch + e.movementY * 0.0025, 0.08, 1.05);
      } else if (this.isDraggingCamera) {
        const dx = e.clientX - this.lastPointerX;
        const dy = e.clientY - this.lastPointerY;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        this.camYaw -= dx * 0.005;
        this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.004, 0.08, 1.05);
      }
    });

    // Touch camera drag on right half of screen
    let camTouchId: number | null = null;
    canvas.addEventListener('touchstart', (e) => {
      if (this.gameState !== 'playing') return;
      this.audio.init();
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.clientX > window.innerWidth * 0.35 && camTouchId === null) {
          camTouchId = t.identifier;
          this.lastPointerX = t.clientX;
          this.lastPointerY = t.clientY;
        }
      }
    });
    canvas.addEventListener('touchmove', (e) => {
      if (this.gameState !== 'playing') return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === camTouchId) {
          const dx = t.clientX - this.lastPointerX;
          const dy = t.clientY - this.lastPointerY;
          this.lastPointerX = t.clientX;
          this.lastPointerY = t.clientY;
          this.camYaw -= dx * 0.006;
          this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.005, 0.08, 1.05);
        }
      }
    });
    canvas.addEventListener('touchend', (e) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === camTouchId) camTouchId = null;
      }
    });
  }

  private handleMobileAction(act: 'punch' | 'kick' | 'jump' | 'dodge' | 'special' | 'blockStart' | 'blockEnd'): void {
    if (this.gameState !== 'playing') return;
    this.audio.init();
    if (act === 'punch') {
      this.player.triggerPunch(this.camYaw, () => this.autoSwitchFromEmptyFirearm());
      if (this.isCoopMode) this.coopClient.send({ type: 'player_attack', anim: 'leftPunch' });
    } else if (act === 'kick') {
      this.player.triggerKick(this.camYaw);
      if (this.isCoopMode) this.coopClient.send({ type: 'player_attack', anim: 'frontKick' });
    } else if (act === 'jump') this.player.triggerJump();
    else if (act === 'dodge') this.player.triggerDodge(this.getMoveWorldDir(), this.camYaw);
    else if (act === 'special') this.activateSelectedPower();
    else if (act === 'blockStart') this.mobileBlockHeld = true;
    else if (act === 'blockEnd') this.mobileBlockHeld = false;
  }

  private equipQuickSlot(slotIdx: number): void {
    const wId = this.saveData.equippedWeapons[slotIdx];
    if (!wId || !this.saveData.unlockedWeapons.includes(wId)) return;
    this.player.setWeapon(wId);
    this.saveData.activeWeapon = wId;
    this.ui.refreshMobileWeaponBar();
    this.saveProgress();
  }

  private selectWeaponAndSlot(weaponId: WeaponId): void {
    if (!this.saveData.unlockedWeapons.includes(weaponId)) return;
    const slots = this.saveData.equippedWeapons;
    if (!slots.includes(weaponId)) {
      if (slots.length < 3) {
        slots.push(weaponId);
      } else {
        const activeIdx = Math.max(0, slots.indexOf(this.saveData.activeWeapon));
        slots[activeIdx] = weaponId;
      }
    }
    this.player.setWeapon(weaponId);
    this.saveData.activeWeapon = weaponId;
    this.ui.refreshMobileWeaponBar();
    this.saveProgress();
  }

  private cycleAllUnlockedWeapons(dir = 1): void {
    const list = this.saveData.unlockedWeapons;
    if (list.length <= 1) return;
    const idx = list.indexOf(this.player.activeWeapon);
    const next = list[(idx + dir + list.length) % list.length];
    this.selectWeaponAndSlot(next);
  }

  private cycleWeapon(): void {
    const list = this.saveData.equippedWeapons.length > 0 ? this.saveData.equippedWeapons : this.saveData.unlockedWeapons;
    if (list.length <= 1) return;
    const idx = list.indexOf(this.player.activeWeapon);
    const next = list[(idx + 1) % list.length];
    this.player.setWeapon(next);
    this.saveData.activeWeapon = next;
    this.ui.refreshMobileWeaponBar();
    this.saveProgress();
  }

  private autoSwitchFromEmptyFirearm(): void {
    const fallback =
      this.saveData.equippedWeapons.find((id) => id !== 'compact_shotgun') ||
      this.saveData.unlockedWeapons.find((id) => id !== 'compact_shotgun') ||
      'katana';
    this.player.setWeapon(fallback);
    this.saveData.activeWeapon = fallback;
    this.ui.refreshMobileWeaponBar();
    this.saveProgress();
  }

  private async createCoopRoom(level: number): Promise<void> {
    if (!isPlayWithFriendsUnlocked(this.saveData)) {
      this.ui.showCoopMenuError('Complete Level 5 to unlock Play With Friends.');
      return;
    }
    try {
      await this.coopClient.connect();
      this.coopClient.send({
        type: 'create_room',
        level,
        completedLevels: this.saveData.completedLevels,
        weapon: this.saveData.activeWeapon,
        fist: this.saveData.equippedFist
      });
    } catch (err) {
      this.ui.showCoopMenuError((err as Error).message);
    }
  }

  private async joinCoopRoom(code: string): Promise<void> {
    if (!isPlayWithFriendsUnlocked(this.saveData)) {
      this.ui.showJoinError('Complete Level 5 to unlock Play With Friends.');
      return;
    }
    if (!code || code.length < 4) {
      this.ui.showJoinError('Invalid room code. Please check and try again.');
      return;
    }
    try {
      await this.coopClient.connect();
      this.coopClient.send({
        type: 'join_room',
        code,
        completedLevels: this.saveData.completedLevels,
        weapon: this.saveData.activeWeapon,
        fist: this.saveData.equippedFist
      });
    } catch (err) {
      this.ui.showJoinError((err as Error).message);
    }
  }

  private handleCoopMessage(msg: Record<string, unknown>): void {
    const type = String(msg.type || '');
    if (type === 'room_created') {
      this.ui.showCoopWaiting(String(msg.code || ''));
    } else if (type === 'join_error') {
      this.ui.showJoinError(String(msg.message || 'Invalid room code. Please check and try again.'));
    } else if (type === 'room_expired' || type === 'room_cancelled') {
      this.coopClient.disconnect();
      this.ui.showScreen('coopMenu');
      this.ui.showCoopMenuError(String(msg.message || 'Room closed.'));
    } else if (type === 'match_start') {
      this.startCoopMatch(
        Number(msg.level) || 5,
        (msg.enemies as CoopEnemyInit[]) || [],
        (msg.players as CoopPlayerInit[]) || []
      );
    } else if (type === 'player_state' && this.isCoopMode) {
      this.remotePos.set(Number(msg.x) || 0, Number(msg.y) || 0, Number(msg.z) || 0);
      this.remoteRotY = Number(msg.rotY) || 0;
      this.remoteHp = Number(msg.hp) ?? 100;
      this.remoteDead = Boolean(msg.dead);
      const w = (msg.weapon as WeaponId) || 'katana';
      if (w !== this.remoteWeapon && this.remoteWarrior) {
        this.remoteWeapon = w;
        this.remoteWarrior.setEquippedWeapon(w);
      }
      if (this.remoteWarrior && typeof msg.anim === 'string') {
        this.remoteWarrior.playAnim(msg.anim as WarriorAnimName, 0.1);
      }
    } else if (type === 'player_attack' && this.isCoopMode && this.remoteWarrior) {
      this.remoteWarrior.playAnim((msg.anim as WarriorAnimName) || 'leftPunch', 0.05);
    } else if (type === 'enemy_damaged' && this.isCoopMode) {
      const enemy = this.coopEnemiesById.get(String(msg.enemyId));
      if (enemy && enemy.state !== 'dead') {
        enemy.hp = Number(msg.hp) ?? enemy.hp;
        enemy.model.triggerHitFlash();
        this.ui.spawnFloatingNumber(enemy.position.clone().add(new THREE.Vector3(0, 1.9, 0)), this.camera, String(msg.damage), 'normal');
      }
    } else if (type === 'enemy_died' && this.isCoopMode) {
      const enemy = this.coopEnemiesById.get(String(msg.enemyId));
      this.coopGhostsDefeated = Number(msg.ghostsDefeated) || this.coopGhostsDefeated + 1;
      if (enemy && enemy.state !== 'dead') {
        enemy.hp = 0;
        enemy.state = 'dead';
        enemy.model.playAnim('death', 0.08);
        this.audio.playEnemyDeath(enemy.position);
      }
    } else if (type === 'enemy_sync' && this.isCoopMode && this.coopSlot === 2) {
      const list = msg.enemies as Array<{ id: string; x: number; z: number }>;
      if (Array.isArray(list)) {
        for (const s of list) {
          const e = this.coopEnemiesById.get(s.id);
          if (e && e.state !== 'dead') {
            e.position.x = THREE.MathUtils.lerp(e.position.x, s.x, 0.45);
            e.position.z = THREE.MathUtils.lerp(e.position.z, s.z, 0.45);
            e.position.y = this.terrain.getHeightAt(e.position.x, e.position.z);
            e.model.root.position.copy(e.position);
          }
        }
      }
    } else if (type === 'player_revived' && this.isCoopMode) {
      if (Number(msg.targetSlot) === this.coopSlot) {
        this.player.isDead = false;
        this.player.hp = Number(msg.hp) || 50;
        this.player.model.playAnim('idle', 0.1);
      } else {
        this.remoteDead = false;
        this.remoteHp = Number(msg.hp) || 50;
      }
    } else if (type === 'coop_victory' && this.isCoopMode) {
      this.gameState = 'ended';
      document.exitPointerLock?.();
      this.audio.stopGameplayMusic();
      const dmg = (msg.damageByPlayer as Record<string, number>) || {};
      this.ui.showCoopResult(true, Number(msg.ghostsDefeated) || 0, dmg['1'] || 0, dmg['2'] || 0);
    } else if (type === 'coop_defeat' && this.isCoopMode) {
      this.gameState = 'ended';
      document.exitPointerLock?.();
      this.audio.stopGameplayMusic();
      const dmg = (msg.damageByPlayer as Record<string, number>) || {};
      this.ui.showCoopResult(false, Number(msg.ghostsDefeated) || 0, dmg['1'] || 0, dmg['2'] || 0);
    } else if (type === 'player_disconnected' && this.isCoopMode) {
      alert(String(msg.message || 'Your friend disconnected. Returning to menu.'));
      this.quitToMenu();
    }
  }

  private startCoopMatch(levelNum: number, enemiesInit: CoopEnemyInit[], playersInit: CoopPlayerInit[]): void {
    this.isCoopMode = true;
    this.coopSlot = this.coopClient.mySlot;
    this.audio.init();
    this.audio.applySettings(this.saveData.audio);
    this.audio.stopBossMusic();
    this.audio.startGameplayMusic();
    this.ui.requestLandscapeOrientation();

    this.clearEnemies();
    this.coopEnemiesById.clear();
    this.vfx.clearAll();
    if (this.remoteWarrior) {
      this.scene.remove(this.remoteWarrior.root);
      this.remoteWarrior.dispose();
    }

    this.currentLevelIdx = Math.max(0, Math.min(9, levelNum - 1));
    const cfg = LEVELS[this.currentLevelIdx];
    this.forest.setAtmosphere(cfg.fogDensity, cfg.moonIntensity);

    this.player.setFist(this.saveData.equippedFist);
    this.player.setWeapon(this.saveData.activeWeapon);
    this.player.shotgunAmmo = this.saveData.shotgunAmmo;
    this.player.shotgunReserve = this.saveData.shotgunReserve;
    this.player.reset();
    this.player.position.x = this.coopSlot === 1 ? -2.2 : 2.2;
    this.player.selectedPower = this.saveData.equippedPower;
    this.player.model.setPlayerTag(`PLAYER ${this.coopSlot}`, this.coopSlot === 1 ? '#38bdf8' : '#f5b942');

    // Spawn remote friend warrior
    const friendSlot = this.coopSlot === 1 ? 2 : 1;
    const friendInfo = playersInit.find((p) => p.slot === friendSlot);
    this.remoteWarrior = new WarriorModel();
    this.remoteWarrior.setPlayerTag(`PLAYER ${friendSlot}`, friendSlot === 1 ? '#38bdf8' : '#f5b942');
    this.remoteWarrior.setEquippedWeapon(friendInfo?.weapon || 'katana');
    if (friendInfo?.fist) this.remoteWarrior.setEquippedFist(friendInfo.fist);
    this.remotePos.set(friendSlot === 1 ? -2.2 : 2.2, 0, 8);
    this.remoteWarrior.root.position.copy(this.remotePos);
    this.remoteHp = 100;
    this.remoteDead = false;
    this.remoteWeapon = friendInfo?.weapon || 'katana';
    this.scene.add(this.remoteWarrior.root);

    // Spawn shared synchronized ghosts
    this.coopTotalGhosts = enemiesInit.length;
    this.coopGhostsDefeated = 0;
    for (const ei of enemiesInit) {
      const e = new Enemy(
        this.scene,
        this.terrain,
        this.vfx,
        this.audio,
        ei.type,
        new THREE.Vector3(ei.x, 0, ei.z),
        cfg.hpMultiplier,
        cfg.dmgMultiplier
      );
      this.enemies.push(e);
      this.coopEnemiesById.set(ei.id, e);
    }

    this.gameState = 'playing';
    this.ui.rebuildPowerHotbar(this.player);
    this.ui.refreshMobileWeaponBar();
    this.ui.showScreen('none');
  }

  private cyclePower(): void {
    const unlocked = this.saveData.unlockedPowers;
    if (unlocked.length <= 1) return;
    const idx = unlocked.indexOf(this.player.selectedPower);
    this.player.selectedPower = unlocked[(idx + 1) % unlocked.length];
  }

  private getMoveInput(): THREE.Vector2 {
    const v = new THREE.Vector2(0, 0);
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) v.y += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) v.y -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) v.x += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) v.x -= 1;
    if (this.ui.joystickVector.lengthSq() > 0.01) {
      v.copy(this.ui.joystickVector);
    }
    if (v.lengthSq() > 1) v.normalize();
    return v;
  }

  private getMoveWorldDir(): THREE.Vector3 {
    const input = this.getMoveInput();
    const camForward = new THREE.Vector3(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw));
    const camRight = new THREE.Vector3(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw));
    return new THREE.Vector3().addScaledVector(camForward, input.y).addScaledVector(camRight, input.x);
  }

  public startLevel(levelNum: number): void {
    this.isCoopMode = false;
    this.coopClient.disconnect();
    this.ui.updateCoopHUD(false, 100, 'katana', false, 100, 'katana', false, 0, 0, false, false);
    if (this.remoteWarrior) {
      this.scene.remove(this.remoteWarrior.root);
      this.remoteWarrior.dispose();
      this.remoteWarrior = null;
    }

    this.audio.init();
    this.audio.applySettings(this.saveData.audio);
    this.audio.stopBossMusic();
    this.audio.startGameplayMusic();
    this.ui.requestLandscapeOrientation();

    this.clearEnemies();
    this.vfx.clearAll();

    this.currentLevelIdx = Math.max(0, Math.min(9, levelNum - 1));
    const cfg = LEVELS[this.currentLevelIdx];

    this.forest.setAtmosphere(cfg.fogDensity, cfg.moonIntensity);
    this.player.setFist(this.saveData.equippedFist);
    this.player.setWeapon(this.saveData.activeWeapon);
    this.player.shotgunAmmo = this.saveData.shotgunAmmo;
    this.player.shotgunReserve = this.saveData.shotgunReserve;
    this.player.reset();
    this.player.selectedPower = this.saveData.equippedPower;

    this.currentWaveIdx = 0;
    this.bossSpawned = false;
    this.activeBoss = null;
    this.enemiesDefeatedInLevel = 0;
    this.attacksLanded = 0;
    this.attacksMissed = 0;
    this.levelTime = 0;
    this.camYaw = 0;
    this.gameState = 'playing';

    this.ui.rebuildPowerHotbar(this.player);
    this.ui.refreshMobileWeaponBar();
    this.ui.showScreen('none');
    this.spawnCurrentWave();
  }

  private spawnCurrentWave(): void {
    const cfg = LEVELS[this.currentLevelIdx];
    const wave = cfg.waves[this.currentWaveIdx];
    if (!wave) return;

    for (const group of wave) {
      for (let i = 0; i < group.count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const dist = 14 + Math.random() * 14;
        const pos = new THREE.Vector3(
          this.player.position.x + Math.cos(angle) * dist,
          0,
          this.player.position.z + Math.sin(angle) * dist
        );
        const r = Math.hypot(pos.x, pos.z);
        if (r > this.terrain.playableRadius - 3) {
          pos.multiplyScalar((this.terrain.playableRadius - 3) / r);
        }
        const enemy = new Enemy(
          this.scene,
          this.terrain,
          this.vfx,
          this.audio,
          group.type,
          pos,
          cfg.hpMultiplier,
          cfg.dmgMultiplier
        );
        this.enemies.push(enemy);
      }
    }
  }

  private spawnBoss(): void {
    const cfg = LEVELS[this.currentLevelIdx];
    this.bossSpawned = true;
    const angle = this.camYaw + Math.PI;
    const spawnPos = new THREE.Vector3(
      Math.sin(angle) * 18,
      0,
      Math.cos(angle) * 18
    );
    const boss = new Enemy(
      this.scene,
      this.terrain,
      this.vfx,
      this.audio,
      cfg.boss.baseType,
      spawnPos,
      cfg.hpMultiplier,
      cfg.dmgMultiplier,
      cfg.boss
    );
    this.enemies.push(boss);
    this.activeBoss = boss;
    this.audio.playBossIntro();
    this.audio.startBossMusic();
    this.ui.showBossBanner(cfg.boss.name);
    this.cameraShake = 0.45;
  }

  private activateSelectedPower(): void {
    this.player.triggerPower(this.saveData.unlockedPowers, this.camYaw, {
      onAreaDamage: (origin, radius, damage, knockback, power, stun, slow, pullIn) => {
        this.applyAreaDamage(origin, radius, damage, knockback, power, stun, slow, pullIn);
      },
      onTargetedStrike: (damage, power, stun) => {
        const target = this.enemies
          .filter((e) => e.state !== 'dead')
          .sort((a, b) => a.position.distanceTo(this.player.position) - b.position.distanceTo(this.player.position))[0];
        if (!target) return null;
        const dir = target.position.clone().sub(this.player.position).setY(0).normalize();
        const res = target.takeDamage(damage, dir, 8, power, stun);
        this.attacksLanded++;
        this.player.comboHits++;
        this.player.bestCombo = Math.max(this.player.bestCombo, this.player.comboHits);
        this.player.comboDisplayTimer = 2.5;
        this.ui.spawnFloatingNumber(target.position.clone().add(new THREE.Vector3(0, 2, 0)), this.camera, String(res.dealt), 'power');
        return target.position.clone();
      }
    });
  }

  private applyAreaDamage(
    origin: THREE.Vector3,
    radius: number,
    damage: number,
    knockback: number,
    power: PowerId,
    stun = 0,
    slow = 0,
    pullIn = false
  ): void {
    for (const enemy of this.enemies) {
      if (enemy.state === 'dead') continue;
      const dist = enemy.position.distanceTo(origin);
      if (dist <= radius + enemy.radius) {
        const dir = pullIn
          ? origin.clone().sub(enemy.position).setY(0)
          : enemy.position.clone().sub(origin).setY(0);
        if (dir.lengthSq() < 0.001) dir.set(0, 0, 1);
        dir.normalize();
        const res = enemy.takeDamage(damage, dir, knockback, power, stun, slow);
        this.attacksLanded++;
        this.player.comboHits++;
        this.player.bestCombo = Math.max(this.player.bestCombo, this.player.comboHits);
        this.player.comboDisplayTimer = 2.5;
        this.player.energy = Math.min(this.player.maxEnergy, this.player.energy + 4);
        this.ui.spawnFloatingNumber(
          enemy.position.clone().add(new THREE.Vector3(0, 2.0, 0)),
          this.camera,
          res.isWeakness ? `${res.dealt}!` : String(res.dealt),
          'power'
        );
      }
    }
    this.cameraShake = Math.max(this.cameraShake, 0.25);
  }

  private togglePause(): void {
    if (this.gameState === 'playing') {
      this.gameState = 'paused';
      document.exitPointerLock?.();
      this.ui.showSettings(true);
    } else if (this.gameState === 'paused') {
      this.gameState = 'playing';
      this.ui.showScreen('none');
    }
  }

  private quitToMenu(): void {
    this.gameState = 'menu';
    this.isCoopMode = false;
    this.coopClient.disconnect();
    this.ui.updateCoopHUD(false, 100, 'katana', false, 100, 'katana', false, 0, 0, false, false);
    if (this.remoteWarrior) {
      this.scene.remove(this.remoteWarrior.root);
      this.remoteWarrior.dispose();
      this.remoteWarrior = null;
    }
    document.exitPointerLock?.();
    this.audio.stopGameplayMusic();
    this.audio.startMenuMusic();
    this.clearEnemies();
    this.vfx.clearAll();
    this.ui.refreshCoopUnlockState();
    this.ui.showScreen('menu');
  }

  private clearEnemies(): void {
    this.enemies.forEach((e) => e.dispose());
    this.enemies = [];
    this.activeBoss = null;
  }

  private loop(now: number): void {
    const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;
    this.totalTime += dt;

    if (this.gameState === 'playing') {
      this.updatePlaying(dt);
    } else if (this.gameState === 'menu') {
      // Gentle atmospheric camera orbit in menu
      this.forest.update(dt, this.totalTime);
      this.camera.position.set(Math.sin(this.totalTime * 0.12) * 16, 6.5, Math.cos(this.totalTime * 0.12) * 16);
      this.camera.lookAt(-6, 12, -30);
    }

    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame((t) => this.loop(t));
  }

  private updatePlaying(dt: number): void {
    this.levelTime += dt;
    this.forest.update(dt, this.totalTime, this.player.position);
    this.vfx.update(dt);

    const moveInput = this.getMoveInput();
    const isRunning = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.ui.joystickVector.length() > 0.78;
    const isBlocking = this.keys.has('KeyF') || this.mobileBlockHeld;

    const attackEvt = this.player.update(
      dt,
      this.totalTime,
      moveInput,
      isRunning,
      isBlocking,
      this.camYaw,
      this.forest.obstacles
    );

    // Handle player melee hit detection
    if (attackEvt) {
      let landed = false;
      for (const enemy of this.enemies) {
        if (enemy.state === 'dead') continue;
        const toEnemy = enemy.position.clone().sub(this.player.position);
        toEnemy.y = 0;
        const dist = toEnemy.length();
        if (dist <= attackEvt.range + enemy.radius) {
          const dir = dist > 0.01 ? toEnemy.clone().divideScalar(dist) : attackEvt.forward.clone();
          if (dir.dot(attackEvt.forward) >= attackEvt.coneDot || dist < 1.35) {
            landed = true;
            if (this.isCoopMode) {
              const enemyId = Array.from(this.coopEnemiesById.entries()).find(([, e]) => e === enemy)?.[0];
              if (enemyId) {
                this.coopClient.send({ type: 'damage_enemy', enemyId, damage: attackEvt.damage });
              }
            }
            const res = enemy.takeDamage(
              attackEvt.damage,
              dir,
              attackEvt.knockback,
              attackEvt.powerTag,
              attackEvt.stunDuration || 0
            );
            this.vfx.spawnHitSparks(enemy.position.clone().add(new THREE.Vector3(0, 1.2, 0)), attackEvt.color, 10);
            this.player.comboHits++;
            this.player.bestCombo = Math.max(this.player.bestCombo, this.player.comboHits);
            this.player.comboDisplayTimer = 2.4;
            this.player.energy = Math.min(this.player.maxEnergy, this.player.energy + 6);
            this.ui.spawnFloatingNumber(
              enemy.position.clone().add(new THREE.Vector3(0, 1.9, 0)),
              this.camera,
              String(res.dealt),
              attackEvt.isHeavy ? 'crit' : 'normal'
            );
          }
        }
      }
      if (landed) {
        this.attacksLanded++;
        if (attackEvt.isHeavy) this.cameraShake = 0.2;
      } else {
        this.attacksMissed++;
      }
    }

    // Projectile collisions
    for (let i = this.vfx.projectiles.length - 1; i >= 0; i--) {
      const p = this.vfx.projectiles[i];
      if (p.fromPlayer) {
        for (const enemy of this.enemies) {
          if (enemy.state === 'dead') continue;
          const enemyCenter = enemy.position.clone().add(new THREE.Vector3(0, 1.2, 0));
          if (p.mesh.position.distanceTo(enemyCenter) <= p.radius + enemy.radius + 0.45) {
            const dir = p.velocity.clone().setY(0).normalize();
            if (this.isCoopMode) {
              const enemyId = Array.from(this.coopEnemiesById.entries()).find(([, e]) => e === enemy)?.[0];
              if (enemyId) this.coopClient.send({ type: 'damage_enemy', enemyId, damage: p.damage });
            }
            const res = enemy.takeDamage(p.damage, dir, 9, 'spirit_beam');
            this.vfx.spawnExplosion(p.mesh.position, p.color, 3.2);
            this.ui.spawnFloatingNumber(enemyCenter, this.camera, String(res.dealt), 'power');
            this.vfx.removeProjectile(i);
            break;
          }
        }
      } else {
        const playerCenter = this.player.position.clone().add(new THREE.Vector3(0, 1.0, 0));
        if (p.mesh.position.distanceTo(playerCenter) <= p.radius + 0.55) {
          const res = this.player.takeDamage(p.damage);
          if (res.actualDamage > 0) {
            this.ui.showDamageFlash();
            this.ui.spawnFloatingNumber(playerCenter, this.camera, res.blocked ? `BLOCKED ${res.actualDamage}` : `-${res.actualDamage}`, 'player-hit');
          }
          this.vfx.spawnHitSparks(p.mesh.position, p.color, 8);
          this.vfx.removeProjectile(i);
        }
      }
    }

    // Update enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const enemy = this.enemies[i];
      enemy.update(dt, this.player.position, this.forest.obstacles, (dmg, _knock, slowSec) => {
        const res = this.player.takeDamage(dmg);
        if (res.actualDamage > 0) {
          if (slowSec && slowSec > 0) {
            this.player.slowTimer = Math.max(this.player.slowTimer, slowSec);
          }
          this.ui.showDamageFlash();
          this.cameraShake = Math.max(this.cameraShake, res.blocked ? 0.08 : 0.24);
          this.ui.spawnFloatingNumber(
            this.player.position.clone().add(new THREE.Vector3(0, 1.7, 0)),
            this.camera,
            res.blocked ? `BLOCK ${res.actualDamage}` : `-${res.actualDamage}`,
            'player-hit'
          );
        }
      });

      if (enemy.removeReady) {
        enemy.dispose();
        this.enemies.splice(i, 1);
        this.enemiesDefeatedInLevel++;
        if (enemy === this.activeBoss) this.activeBoss = null;
      }
    }

    // Check player death (single-player vs co-op)
    if (this.player.isDead && !this.isCoopMode) {
      this.gameState = 'ended';
      document.exitPointerLock?.();
      this.audio.stopGameplayMusic();
      window.setTimeout(() => this.ui.showScreen('death'), 900);
      return;
    }

    // Co-Op Remote Sync
    if (this.isCoopMode) {
      if (this.remoteWarrior) {
        this.remoteWarrior.root.position.lerp(this.remotePos, Math.min(1, dt * 12));
        this.remoteWarrior.root.rotation.y = this.remoteRotY;
        this.remoteWarrior.update(dt, this.totalTime);
      }
      this.coopSyncAccum += dt;
      if (this.coopSyncAccum >= 0.06) {
        this.coopSyncAccum = 0;
        this.coopClient.send({
          type: 'player_state',
          x: this.player.position.x,
          y: this.player.position.y,
          z: this.player.position.z,
          rotY: this.player.rotationY,
          anim: this.player.model.currentAnim,
          hp: this.player.hp,
          weapon: this.player.activeWeapon,
          fist: this.player.equippedFist,
          dead: this.player.isDead
        });
        if (this.coopSlot === 1) {
          const enemySync = Array.from(this.coopEnemiesById.entries())
            .filter(([, e]) => e.state !== 'dead')
            .map(([id, e]) => ({ id, x: e.position.x, z: e.position.z }));
          this.coopClient.send({ type: 'enemy_sync', enemies: enemySync });
        }
      }

      const p1Hp = this.coopSlot === 1 ? this.player.hp : this.remoteHp;
      const p1Wpn = this.coopSlot === 1 ? this.player.activeWeapon : this.remoteWeapon;
      const p1Dead = this.coopSlot === 1 ? this.player.isDead : this.remoteDead;
      const p2Hp = this.coopSlot === 2 ? this.player.hp : this.remoteHp;
      const p2Wpn = this.coopSlot === 2 ? this.player.activeWeapon : this.remoteWeapon;
      const p2Dead = this.coopSlot === 2 ? this.player.isDead : this.remoteDead;
      const canRevive = !this.player.isDead && this.remoteDead && this.player.position.distanceTo(this.remotePos) < 4.5;
      this.ui.updateCoopHUD(
        true,
        p1Hp,
        p1Wpn,
        p1Dead,
        p2Hp,
        p2Wpn,
        p2Dead,
        this.coopGhostsDefeated,
        this.coopTotalGhosts,
        this.coopClient.connected,
        canRevive
      );
    }

    // Wave & Boss Progression (single-player only; co-op progression is server-authoritative)
    const livingEnemies = this.enemies.filter((e) => e.state !== 'dead').length;
    const cfg = LEVELS[this.currentLevelIdx];
    if (!this.isCoopMode && livingEnemies === 0 && this.enemies.length === 0) {
      if (this.currentWaveIdx + 1 < cfg.waves.length) {
        this.currentWaveIdx++;
        this.spawnCurrentWave();
      } else if (!this.bossSpawned) {
        this.spawnBoss();
      } else {
        // Level Completed! Evaluate performance & grant rewards + authoritative weapon unlock
        this.gameState = 'ended';
        document.exitPointerLock?.();
        this.audio.stopGameplayMusic();

        this.saveData.shotgunAmmo = this.player.shotgunAmmo;
        this.saveData.shotgunReserve = this.player.shotgunReserve;

        const telemetry: CombatTelemetry = {
          level: cfg.level,
          remainingHp: this.player.hp,
          maxHp: this.player.maxHp,
          damageReceived: this.player.damageReceived,
          attacksLanded: this.attacksLanded,
          attacksMissed: this.attacksMissed,
          ghostsDefeated: Math.min(cfg.totalGhosts, this.enemiesDefeatedInLevel),
          timeTakenSec: this.levelTime,
          successfulDodges: this.player.successfulDodges,
          successfulBlocks: this.player.successfulBlocks,
          bestCombo: this.player.bestCombo,
          powersUsed: this.player.powersUsed
        };

        const reward = evaluateAndGrantRewards(this.saveData, telemetry, cfg.totalGhosts);
        this.saveProgress();
        this.ui.refreshCoopUnlockState();

        if (cfg.level === 10) {
          this.ui.showFinalVictory(this.enemiesDefeatedInLevel, this.levelTime);
        } else {
          this.ui.showLevelComplete(telemetry, reward);
        }
        return;
      }
    }

    // Smooth Third-Person Camera with Tree Anti-Clipping
    let camDist = 5.8;
    const targetLook = this.player.position.clone().add(new THREE.Vector3(0, 1.6, 0));
    const camDir = new THREE.Vector3(
      Math.sin(this.camYaw) * Math.cos(this.camPitch),
      Math.sin(this.camPitch),
      Math.cos(this.camYaw) * Math.cos(this.camPitch)
    ).normalize();

    // Prevent camera from clipping into tree trunks
    for (const obs of this.forest.obstacles) {
      const toObsX = obs.x - targetLook.x;
      const toObsZ = obs.z - targetLook.z;
      const proj = toObsX * camDir.x + toObsZ * camDir.z;
      if (proj > 0.5 && proj < camDist) {
        const perpSq = toObsX * toObsX + toObsZ * toObsZ - proj * proj;
        const blockRadius = obs.radius + 0.55;
        if (perpSq < blockRadius * blockRadius) {
          camDist = Math.min(camDist, Math.max(2.4, proj - blockRadius));
        }
      }
    }

    const desiredCamPos = targetLook.clone().addScaledVector(camDir, camDist);
    const groundAtCam = this.terrain.getHeightAt(desiredCamPos.x, desiredCamPos.z) + 0.85;
    if (desiredCamPos.y < groundAtCam) desiredCamPos.y = groundAtCam;

    this.camPosCurrent.lerp(desiredCamPos, Math.min(1, dt * 12));
    this.camLookCurrent.lerp(targetLook, Math.min(1, dt * 15));

    this.camera.position.copy(this.camPosCurrent);
    if (this.cameraShake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.cameraShake;
      this.camera.position.y += (Math.random() - 0.5) * this.cameraShake;
      this.cameraShake = Math.max(0, this.cameraShake - dt * 1.4);
    }
    this.camera.lookAt(this.camLookCurrent);

    // Update 3D Audio Listener
    const camForward = new THREE.Vector3();
    this.camera.getWorldDirection(camForward);
    this.audio.updateListener(this.camera.position, camForward, this.camera.up);

    // Update HUD (Normal Ghost count matches Level number; Boss shown separately)
    const normalRemaining = Math.max(0, cfg.totalGhosts - this.enemiesDefeatedInLevel);
    const waveLabel = this.bossSpawned
      ? 'BOSS ENCOUNTER'
      : `WAVE ${this.currentWaveIdx + 1}/${cfg.waves.length} • GHOSTS: ${normalRemaining}/${cfg.totalGhosts}`;
    this.ui.updateHUD(this.player, cfg.level, cfg.title, waveLabel, livingEnemies, this.activeBoss);
  }
}
