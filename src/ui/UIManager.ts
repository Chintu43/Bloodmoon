import * as THREE from 'three';
import { LEVELS } from '../data/levels';
import { FIST_MAP, LEGENDARY_FISTS, POWER_MAP, POWERS } from '../data/powers';
import { WEAPON_MAP, WEAPONS } from '../data/weapons';
import { getWeaponPreviewDataUrl } from '../entities/WeaponPreviewRenderer';
import {
  CombatTelemetry,
  FistId,
  GraphicsQuality,
  PowerId,
  SaveData,
  TouchMode,
  WeaponId
} from '../types/game';
import { isPlayWithFriendsUnlocked, LevelRewardResult } from '../combat/Progression';
import { Player } from '../entities/Player';
import { Enemy } from '../entities/Enemy';

export type ScreenName =
  | 'none'
  | 'menu'
  | 'levels'
  | 'weapons'
  | 'powers'
  | 'fists'
  | 'coopMenu'
  | 'coopWait'
  | 'coopJoin'
  | 'coopResult'
  | 'settings'
  | 'howto'
  | 'complete'
  | 'death'
  | 'victory';

export interface UIActions {
  onPlayCampaign: () => void;
  onStartLevel: (level: number) => void;
  onRestartLevel: () => void;
  onNextLevel: () => void;
  onPauseToggle: () => void;
  onQuitToMenu: () => void;
  onSelectPower: (power: PowerId) => void;
  onEquipFist: (fist: FistId | null) => void;
  onSwitchWeapon: () => void;
  onEquipQuickSlot: (slotIndex: number) => void;
  onSelectWeapon: (weaponId: WeaponId) => void;
  onWeaponsChanged: () => void;
  onCreateRoom: (level: number) => void;
  onJoinRoom: (code: string) => void;
  onCancelRoom: () => void;
  onCoopRevive: () => void;
  onCoopRetry: () => void;
  onSettingsChanged: (save: SaveData) => void;
  onMobileAction: (action: 'punch' | 'kick' | 'jump' | 'dodge' | 'special' | 'blockStart' | 'blockEnd') => void;
}

export class UIManager {
  private screens: Record<Exclude<ScreenName, 'none'>, HTMLElement>;
  private hud = document.getElementById('hud')!;
  private mobileControls = document.getElementById('mobile-controls')!;
  private damageVignette = document.getElementById('damage-vignette')!;
  private orientationAttempted = false;
  private bossBanner = document.getElementById('boss-banner')!;
  private bossBannerName = document.getElementById('boss-banner-name')!;
  private floatingLayer = document.getElementById('floating-text-layer')!;

  private hpFill = document.getElementById('hp-fill')!;
  private hpText = document.getElementById('hp-text')!;
  private energyFill = document.getElementById('energy-fill')!;
  private energyText = document.getElementById('energy-text')!;
  private statusEffects = document.getElementById('status-effects')!;
  private levelTitle = document.getElementById('hud-level-title')!;
  private waveInfo = document.getElementById('hud-wave-info')!;
  private bossHud = document.getElementById('boss-hud')!;
  private bossHudName = document.getElementById('boss-hud-name')!;
  private bossHpFill = document.getElementById('boss-hp-fill')!;
  private comboDisplay = document.getElementById('combo-display')!;
  private comboCount = document.getElementById('combo-count')!;
  private powerHotbar = document.getElementById('power-hotbar')!;

  public joystickVector = new THREE.Vector2(0, 0);
  private settingsOpenedFromPause = false;
  private fistPreviewAnimId: number | null = null;
  private fistPreviewRenderer: THREE.WebGLRenderer | null = null;

  constructor(private saveData: SaveData, private actions: UIActions) {
    this.screens = {
      menu: document.getElementById('screen-menu')!,
      levels: document.getElementById('screen-levels')!,
      weapons: document.getElementById('screen-weapons')!,
      powers: document.getElementById('screen-powers')!,
      fists: document.getElementById('screen-fists')!,
      coopMenu: document.getElementById('screen-coop-menu')!,
      coopWait: document.getElementById('screen-coop-wait')!,
      coopJoin: document.getElementById('screen-coop-join')!,
      coopResult: document.getElementById('screen-coop-result')!,
      settings: document.getElementById('screen-settings')!,
      howto: document.getElementById('screen-howto')!,
      complete: document.getElementById('screen-complete')!,
      death: document.getElementById('screen-death')!,
      victory: document.getElementById('screen-victory')!
    };

    this.bindButtons();
    this.bindJoystick();
    this.syncSettingsUI();
    this.refreshTouchVisibility();
    this.refreshCoopUnlockState();

    window.addEventListener('resize', () => this.refreshTouchVisibility());
    window.addEventListener('orientationchange', () => this.refreshTouchVisibility());
  }

  private bindButtons(): void {
    document.getElementById('btn-play')!.onclick = () => this.actions.onPlayCampaign();
    document.getElementById('btn-coop')!.onclick = () => {
      if (!this.isCoopUnlocked()) {
        return;
      }
      this.populateCoopLevelSelect();
      document.getElementById('coop-menu-error')!.classList.add('hidden');
      this.showScreen('coopMenu');
    };
    document.getElementById('btn-levels')!.onclick = () => {
      this.renderLevelsGrid();
      this.showScreen('levels');
    };
    document.getElementById('btn-weapons')!.onclick = () => {
      this.renderWeaponsGrid();
      this.showScreen('weapons');
    };
    document.getElementById('btn-powers')!.onclick = () => {
      this.renderPowersGrid();
      this.showScreen('powers');
    };
    document.getElementById('btn-fists')!.onclick = () => {
      this.renderFistsGrid();
      this.showScreen('fists');
    };
    document.getElementById('btn-switch-weapon')!.onclick = () => this.actions.onSwitchWeapon();
    document.getElementById('btn-close-weapon-drawer')!.onclick = () => this.toggleWeaponDrawer(false);

    // 4 Mobile Weapon Quick-Slot Buttons (above Punch & Kick)
    [0, 1, 2].forEach((idx) => {
      const btn = document.getElementById(`m-wpn-${idx}`)!;
      const handler = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
        this.actions.onEquipQuickSlot(idx);
      };
      btn.addEventListener('touchstart', handler, { passive: false });
      btn.addEventListener('mousedown', handler);
    });
    const moreBtn = document.getElementById('m-wpn-more')!;
    const moreHandler = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      this.toggleWeaponDrawer();
    };
    moreBtn.addEventListener('touchstart', moreHandler, { passive: false });
    moreBtn.addEventListener('mousedown', moreHandler);

    document.getElementById('btn-create-room')!.onclick = () => {
      const lvl = Number((document.getElementById('coop-level-select') as HTMLSelectElement).value) || 5;
      this.actions.onCreateRoom(lvl);
    };
    document.getElementById('btn-enter-code')!.onclick = () => {
      document.getElementById('join-error-msg')!.classList.add('hidden');
      (document.getElementById('input-room-code') as HTMLInputElement).value = '';
      this.showScreen('coopJoin');
    };
    document.getElementById('btn-copy-code')!.onclick = () => {
      const code = document.getElementById('wait-room-code')!.textContent || '';
      navigator.clipboard?.writeText(code).catch(() => {});
      const btn = document.getElementById('btn-copy-code')!;
      btn.textContent = 'COPIED!';
      window.setTimeout(() => {
        btn.textContent = 'COPY CODE';
      }, 1600);
    };
    document.getElementById('btn-cancel-room')!.onclick = () => this.actions.onCancelRoom();
    document.getElementById('btn-join-room')!.onclick = () => {
      const code = (document.getElementById('input-room-code') as HTMLInputElement).value.trim().toUpperCase();
      this.actions.onJoinRoom(code);
    };
    document.getElementById('btn-join-back')!.onclick = () => this.showScreen('coopMenu');
    document.getElementById('btn-coop-revive')!.onclick = () => this.actions.onCoopRevive();
    document.getElementById('btn-coop-retry')!.onclick = () => this.actions.onCoopRetry();
    document.getElementById('btn-coop-home')!.onclick = () => this.actions.onQuitToMenu();
    document.getElementById('btn-settings')!.onclick = () => {
      this.showSettings(false);
    };
    document.getElementById('btn-howto')!.onclick = () => this.showScreen('howto');
    document.getElementById('btn-pause')!.onclick = () => this.actions.onPauseToggle();

    // Reliable Back-to-Menu handling for every screen (no shared stale state!)
    document.querySelectorAll('.btn-back').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isSettingsBack = (btn as HTMLElement).id === 'btn-settings-back';
        if (isSettingsBack && this.settingsOpenedFromPause) {
          this.actions.onPauseToggle();
        } else {
          this.actions.onQuitToMenu();
        }
      });
    });

    document.getElementById('btn-resume-from-settings')!.onclick = () => this.actions.onPauseToggle();
    document.getElementById('btn-quit-to-menu')!.onclick = () => this.actions.onQuitToMenu();

    document.getElementById('btn-next-level')!.onclick = () => this.actions.onNextLevel();
    document.getElementById('btn-replay-level')!.onclick = () => this.actions.onRestartLevel();
    document.getElementById('btn-complete-menu')!.onclick = () => this.actions.onQuitToMenu();

    document.getElementById('btn-restart-level')!.onclick = () => this.actions.onRestartLevel();
    document.getElementById('btn-death-menu')!.onclick = () => this.actions.onQuitToMenu();
    document.getElementById('btn-victory-menu')!.onclick = () => this.actions.onQuitToMenu();

    // Graphics buttons
    document.querySelectorAll('#graphics-options .btn-opt').forEach((b) => {
      b.addEventListener('click', () => {
        const q = (b as HTMLElement).dataset.quality as GraphicsQuality;
        this.saveData.graphics = q;
        this.syncSettingsUI();
        this.actions.onSettingsChanged(this.saveData);
      });
    });

    // Touch mode buttons
    document.querySelectorAll('#touch-options .btn-opt').forEach((b) => {
      b.addEventListener('click', () => {
        const t = (b as HTMLElement).dataset.touch as TouchMode;
        this.saveData.touchMode = t;
        this.syncSettingsUI();
        this.refreshTouchVisibility();
        this.actions.onSettingsChanged(this.saveData);
      });
    });

    // Audio Sliders
    const bindSlider = (id: string, valId: string, key: 'music' | 'ambience' | 'sfx' | 'ghostVoices') => {
      const input = document.getElementById(id) as HTMLInputElement;
      const label = document.getElementById(valId)!;
      input.addEventListener('input', () => {
        const v = Number(input.value);
        label.textContent = `${v}%`;
        this.saveData.audio[key] = v / 100;
        this.actions.onSettingsChanged(this.saveData);
      });
    };
    bindSlider('vol-music', 'vol-music-val', 'music');
    bindSlider('vol-ambience', 'vol-ambience-val', 'ambience');
    bindSlider('vol-sfx', 'vol-sfx-val', 'sfx');
    bindSlider('vol-ghosts', 'vol-ghosts-val', 'ghostVoices');

    // Mobile action buttons
    const bindMobile = (id: string, act: 'punch' | 'kick' | 'jump' | 'dodge' | 'special') => {
      const el = document.getElementById(id)!;
      el.addEventListener('touchstart', (e) => {
        e.preventDefault();
        this.actions.onMobileAction(act);
      });
      el.addEventListener('mousedown', (e) => {
        e.preventDefault();
        this.actions.onMobileAction(act);
      });
    };
    bindMobile('m-btn-punch', 'punch');
    bindMobile('m-btn-kick', 'kick');
    bindMobile('m-btn-jump', 'jump');
    bindMobile('m-btn-dodge', 'dodge');
    bindMobile('m-btn-special', 'special');

    const blockBtn = document.getElementById('m-btn-block')!;
    blockBtn.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.actions.onMobileAction('blockStart');
    });
    blockBtn.addEventListener('touchend', (e) => {
      e.preventDefault();
      this.actions.onMobileAction('blockEnd');
    });
    blockBtn.addEventListener('mousedown', () => this.actions.onMobileAction('blockStart'));
    blockBtn.addEventListener('mouseup', () => this.actions.onMobileAction('blockEnd'));
  }

  private bindJoystick(): void {
    const zone = document.getElementById('joystick-zone')!;
    const stick = document.getElementById('joystick-stick')!;
    let activeTouchId: number | null = null;
    const maxDist = 42;

    const updateStick = (clientX: number, clientY: number) => {
      const rect = zone.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxDist) {
        dx = (dx / dist) * maxDist;
        dy = (dy / dist) * maxDist;
      }
      stick.style.transform = `translate(${dx}px, ${dy}px)`;
      this.joystickVector.set(dx / maxDist, -dy / maxDist);
    };

    const resetStick = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === activeTouchId) {
          activeTouchId = null;
          stick.style.transform = 'translate(0px, 0px)';
          this.joystickVector.set(0, 0);
          break;
        }
      }
    };

    zone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (activeTouchId === null && e.changedTouches.length > 0) {
        const t = e.changedTouches[0];
        activeTouchId = t.identifier;
        updateStick(t.clientX, t.clientY);
      }
    }, { passive: false });
    zone.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === activeTouchId) {
          updateStick(e.changedTouches[i].clientX, e.changedTouches[i].clientY);
        }
      }
    }, { passive: false });
    zone.addEventListener('touchend', resetStick);
    zone.addEventListener('touchcancel', resetStick);
  }

  public isMobileDevice(): boolean {
    const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const mobileUA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
    const hasTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    return hasTouch && (coarsePointer || mobileUA);
  }

  public async requestLandscapeOrientation(): Promise<void> {
    if (!this.isMobileDevice() || this.orientationAttempted) return;
    this.orientationAttempted = true;

    try {
      const el = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void>;
      };
      if (!document.fullscreenElement) {
        if (typeof el.requestFullscreen === 'function') {
          await el.requestFullscreen();
        } else if (typeof el.webkitRequestFullscreen === 'function') {
          await el.webkitRequestFullscreen();
        }
      }
    } catch {
      // Fullscreen not supported or declined; continue smoothly without blocking
    }

    try {
      const orient = screen.orientation as unknown as { lock?: (mode: string) => Promise<void> };
      if (orient && typeof orient.lock === 'function') {
        await orient.lock('landscape');
      }
    } catch {
      // Orientation lock not supported (e.g. iOS Safari); responsive layout handles portrait seamlessly
    }
    this.refreshTouchVisibility();
  }

  public refreshTouchVisibility(): void {
    const mobile = this.isMobileDevice();
    const showControls =
      this.saveData.touchMode === 'on' || (this.saveData.touchMode === 'auto' && mobile);
    document.body.classList.toggle('is-mobile', showControls);
    this.mobileControls.classList.toggle('hidden', !showControls);

    const isPortrait = window.innerHeight > window.innerWidth;
    document.body.classList.toggle('is-mobile-portrait', showControls && isPortrait);
  }

  private syncSettingsUI(): void {
    document.querySelectorAll('#graphics-options .btn-opt').forEach((b) => {
      b.classList.toggle('active', (b as HTMLElement).dataset.quality === this.saveData.graphics);
    });
    document.querySelectorAll('#touch-options .btn-opt').forEach((b) => {
      b.classList.toggle('active', (b as HTMLElement).dataset.touch === this.saveData.touchMode);
    });
    (document.getElementById('vol-music') as HTMLInputElement).value = String(Math.round(this.saveData.audio.music * 100));
    document.getElementById('vol-music-val')!.textContent = `${Math.round(this.saveData.audio.music * 100)}%`;
    (document.getElementById('vol-ambience') as HTMLInputElement).value = String(Math.round(this.saveData.audio.ambience * 100));
    document.getElementById('vol-ambience-val')!.textContent = `${Math.round(this.saveData.audio.ambience * 100)}%`;
    (document.getElementById('vol-sfx') as HTMLInputElement).value = String(Math.round(this.saveData.audio.sfx * 100));
    document.getElementById('vol-sfx-val')!.textContent = `${Math.round(this.saveData.audio.sfx * 100)}%`;
    const gv = Math.round((this.saveData.audio.ghostVoices ?? 0.85) * 100);
    (document.getElementById('vol-ghosts') as HTMLInputElement).value = String(gv);
    document.getElementById('vol-ghosts-val')!.textContent = `${gv}%`;
  }

  public showScreen(name: ScreenName): void {
    this.stopFistPreview();
    if (name !== 'settings') {
      this.settingsOpenedFromPause = false;
    }
    Object.values(this.screens).forEach((el) => el.classList.add('hidden'));
    if (name !== 'none') {
      this.screens[name].classList.remove('hidden');
      this.hud.classList.add('hidden');
    } else {
      this.hud.classList.remove('hidden');
    }
  }

  public showSettings(fromPause: boolean): void {
    this.settingsOpenedFromPause = fromPause;
    document.getElementById('btn-resume-from-settings')!.classList.toggle('hidden', !fromPause);
    document.getElementById('btn-quit-to-menu')!.classList.toggle('hidden', !fromPause);
    document.getElementById('btn-settings-back')!.classList.toggle('hidden', fromPause);
    this.showScreen('settings');
  }

  public isCoopUnlocked(): boolean {
    return isPlayWithFriendsUnlocked(this.saveData);
  }

  public refreshCoopUnlockState(): void {
    const unlocked = this.isCoopUnlocked();
    const btn = document.getElementById('btn-coop') as HTMLButtonElement;
    const label = document.getElementById('btn-coop-label')!;
    const sub = document.getElementById('btn-coop-sub')!;
    btn.classList.toggle('locked', !unlocked);
    btn.setAttribute('aria-disabled', String(!unlocked));
    label.textContent = unlocked ? '🤝 PLAY WITH FRIENDS' : '🔒 PLAY WITH FRIENDS';
    sub.textContent = unlocked
      ? '2-Player Online Co-Op Unlocked!'
      : 'Complete Level 5 to unlock Play With Friends.';
  }

  private populateCoopLevelSelect(): void {
    const sel = document.getElementById('coop-level-select') as HTMLSelectElement;
    sel.innerHTML = '';
    LEVELS.forEach((l) => {
      if (l.level <= this.saveData.highestUnlockedLevel) {
        const opt = document.createElement('option');
        opt.value = String(l.level);
        opt.textContent = `Level ${l.level} — ${l.title} (${l.totalGhosts} Ghosts)`;
        sel.appendChild(opt);
      }
    });
    sel.value = String(Math.min(5, this.saveData.highestUnlockedLevel));
  }

  public showCoopWaiting(code: string): void {
    document.getElementById('wait-room-code')!.textContent = code;
    document.getElementById('wait-p2-status')!.textContent = 'Waiting for friend...';
    document.getElementById('wait-conn-status')!.textContent = 'Connected';
    this.showScreen('coopWait');
  }

  public showCoopMenuError(msg: string): void {
    const el = document.getElementById('coop-menu-error')!;
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  public showJoinError(msg: string): void {
    const el = document.getElementById('join-error-msg')!;
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  public updateCoopHUD(
    visible: boolean,
    p1Hp: number,
    p1Weapon: WeaponId,
    p1Dead: boolean,
    p2Hp: number,
    p2Weapon: WeaponId,
    p2Dead: boolean,
    ghostsDefeated: number,
    totalGhosts: number,
    connected: boolean,
    canRevive: boolean
  ): void {
    const hud = document.getElementById('coop-hud')!;
    hud.classList.toggle('hidden', !visible);
    if (!visible) return;
    document.getElementById('coop-p1-hp')!.textContent = `${Math.max(0, Math.round(p1Hp))} HP`;
    document.getElementById('coop-p1-wpn')!.textContent = WEAPON_MAP[p1Weapon]?.name || p1Weapon;
    document.getElementById('coop-p1-st')!.textContent = p1Dead ? 'DOWN' : 'ALIVE';
    document.getElementById('coop-p2-hp')!.textContent = `${Math.max(0, Math.round(p2Hp))} HP`;
    document.getElementById('coop-p2-wpn')!.textContent = WEAPON_MAP[p2Weapon]?.name || p2Weapon;
    document.getElementById('coop-p2-st')!.textContent = p2Dead ? 'DOWN' : 'ALIVE';
    document.getElementById('coop-shared-ghosts')!.textContent = `GHOSTS: ${ghostsDefeated} / ${totalGhosts}`;
    document.getElementById('coop-conn-status')!.textContent = connected ? '● CONNECTED' : '○ RECONNECTING';
    document.getElementById('btn-coop-revive')!.classList.toggle('hidden', !canRevive);
  }

  public showCoopResult(victory: boolean, ghostsDefeated: number, p1Dmg: number, p2Dmg: number): void {
    document.getElementById('coop-res-badge')!.textContent = victory ? 'CO-OP VICTORY' : 'CO-OP DEFEAT';
    document.getElementById('coop-res-title')!.textContent = victory ? 'GHOSTS VANQUISHED' : 'BOTH WARRIORS FALLEN';
    document.getElementById('coop-res-ghosts')!.textContent = String(ghostsDefeated);
    document.getElementById('coop-res-p1dmg')!.textContent = String(p1Dmg);
    document.getElementById('coop-res-p2dmg')!.textContent = String(p2Dmg);
    this.showScreen('coopResult');
  }

  public toggleWeaponDrawer(force?: boolean): void {
    const drawer = document.getElementById('weapon-drawer')!;
    const willShow = force !== undefined ? force : drawer.classList.contains('hidden');
    drawer.classList.toggle('hidden', !willShow);
    if (willShow) {
      this.renderWeaponDrawer();
    }
  }

  public renderWeaponDrawer(): void {
    const list = document.getElementById('weapon-drawer-list')!;
    list.innerHTML = '';
    for (const id of this.saveData.unlockedWeapons) {
      const w = WEAPON_MAP[id];
      if (!w) continue;
      const isActive = this.saveData.activeWeapon === id;
      const item = document.createElement('div');
      item.className = `weapon-drawer-item ${isActive ? 'active' : ''}`;
      const thumb = getWeaponPreviewDataUrl(id);
      item.innerHTML = `
        ${thumb ? `<img src="${thumb}" alt="${w.name}" />` : ''}
        <span>${w.shortName}</span>
        <span style="font-size:9px;color:#93c5fd;">${w.isFirearm ? `${this.saveData.shotgunAmmo}/${this.saveData.shotgunReserve}` : `DMG ${w.damage}`}</span>
      `;
      item.onclick = (e) => {
        e.stopPropagation();
        this.actions.onSelectWeapon(id);
        this.toggleWeaponDrawer(false);
      };
      list.appendChild(item);
    }
  }

  public refreshMobileWeaponBar(): void {
    const slots = this.saveData.equippedWeapons;
    for (let i = 0; i < 3; i++) {
      const btn = document.getElementById(`m-wpn-${i}`)!;
      const wId = slots[i];
      if (!wId || !WEAPON_MAP[wId]) {
        btn.className = 'm-wpn-btn locked';
        btn.innerHTML = `<span>EMPTY</span>`;
        continue;
      }
      const w = WEAPON_MAP[wId];
      const active = this.saveData.activeWeapon === wId;
      const thumb = getWeaponPreviewDataUrl(wId);
      btn.className = `m-wpn-btn ${active ? 'active' : ''}`;
      btn.innerHTML = `
        ${thumb ? `<img src="${thumb}" alt="${w.shortName}" />` : ''}
        <span>${w.shortName}</span>
      `;
    }
  }

  public renderWeaponsGrid(): void {
    const grid = document.getElementById('weapons-grid')!;
    grid.innerHTML = '';
    WEAPONS.forEach((w) => {
      const unlocked = this.saveData.unlockedWeapons.includes(w.id);
      const inLoadout = this.saveData.equippedWeapons.includes(w.id);
      const isActive = this.saveData.activeWeapon === w.id;
      const card = document.createElement('div');
      card.className = `weapon-card ${unlocked ? '' : 'locked'} ${isActive ? 'equipped' : ''}`;

      const thumb = getWeaponPreviewDataUrl(w.id);
      const statusText = isActive ? 'EQUIPPED (ACTIVE)' : inLoadout ? 'IN QUICK SLOT' : unlocked ? 'UNLOCKED' : `LOCKED • LVL ${w.unlockLevel}`;
      const statusColor = isActive ? '#4ade80' : inLoadout ? '#38bdf8' : unlocked ? '#f5b942' : '#94a3b8';

      card.innerHTML = `
        <div class="weapon-preview-wrap">
          ${thumb ? `<img class="weapon-preview-img" src="${thumb}" alt="${w.name}" />` : `<div style="color:#94a3b8;font-size:12px;">${w.name}</div>`}
        </div>
        <div class="power-card-head">
          <span style="color:${w.color};font-size:15px;">${w.name}</span>
          <span style="margin-left:auto;font-size:10px;color:${statusColor};">${statusText}</span>
        </div>
        <div class="weapon-stats-row">
          <span class="weapon-stat-pill">${w.type}</span>
          <span class="weapon-stat-pill">LVL ${w.unlockLevel}</span>
          <span class="weapon-stat-pill">DMG ${w.damage}</span>
          <span class="weapon-stat-pill">SPD ${w.speedMult}x</span>
          <span class="weapon-stat-pill">RNG ${w.range}</span>
          ${w.isFirearm ? `<span class="weapon-stat-pill">AMMO ${this.saveData.shotgunAmmo}/${this.saveData.shotgunReserve}</span>` : ''}
        </div>
        <div class="power-card-desc">${w.specialDesc}</div>
      `;

      if (unlocked) {
        const btn = document.createElement('button');
        btn.className = `btn weapon-equip-btn ${isActive ? '' : 'btn-primary'}`;
        btn.textContent = isActive ? 'EQUIPPED ✓' : 'EQUIP WEAPON';
        btn.onclick = () => {
          this.actions.onSelectWeapon(w.id);
          this.renderWeaponsGrid();
        };
        card.appendChild(btn);
      }

      grid.appendChild(card);
    });
  }

  public renderLevelsGrid(): void {
    const grid = document.getElementById('levels-grid')!;
    grid.innerHTML = '';
    LEVELS.forEach((lvl) => {
      const unlocked = lvl.level <= this.saveData.highestUnlockedLevel;
      const completed = this.saveData.completedLevels.includes(lvl.level);
      const card = document.createElement('div');
      card.className = `level-card ${unlocked ? '' : 'locked'}`;
      card.innerHTML = `
        <div class="level-card-num">LEVEL ${lvl.level} ${completed ? '✓' : ''}</div>
        <div class="level-card-name">${lvl.title}</div>
        <div class="level-card-boss">${lvl.totalGhosts} Ghost${lvl.totalGhosts > 1 ? 's' : ''} • Boss: ${lvl.boss.name}</div>
      `;
      if (unlocked) {
        card.onclick = () => this.actions.onStartLevel(lvl.level);
      }
      grid.appendChild(card);
    });
  }

  public renderPowersGrid(): void {
    const grid = document.getElementById('powers-grid')!;
    grid.innerHTML = '';
    POWERS.forEach((p) => {
      const unlocked = this.saveData.unlockedPowers.includes(p.id);
      const equipped = this.saveData.equippedPower === p.id;
      const card = document.createElement('div');
      card.className = `power-card ${unlocked ? '' : 'locked'} ${equipped ? 'equipped' : ''}`;
      card.style.cursor = unlocked ? 'pointer' : 'not-allowed';
      card.innerHTML = `
        <div class="power-card-head">
          <span>${p.icon}</span>
          <span>${p.name}</span>
          <span style="margin-left:auto;font-size:10px;color:${equipped ? '#4ade80' : '#f5b942'}">
            ${equipped ? 'EQUIPPED' : unlocked ? 'CLICK TO EQUIP' : 'LOCKED'}
          </span>
        </div>
        <div style="font-size:10.5px;color:#93c5fd;margin-bottom:4px;">
          ${p.category} • Energy: ${p.energyCost} • CD: ${p.cooldown}s
        </div>
        <div class="power-card-desc">${p.description}</div>
      `;
      if (unlocked) {
        card.onclick = () => {
          this.saveData.equippedPower = p.id;
          this.actions.onSelectPower(p.id);
          this.renderPowersGrid();
        };
      }
      grid.appendChild(card);
    });
  }

  public renderFistsGrid(): void {
    const grid = document.getElementById('fists-grid')!;
    grid.innerHTML = '';
    LEGENDARY_FISTS.forEach((f) => {
      const unlocked = this.saveData.unlockedFists.includes(f.id);
      const equipped = this.saveData.equippedFist === f.id;
      const card = document.createElement('div');
      card.className = `power-card ${unlocked ? '' : 'locked'} ${equipped ? 'equipped' : ''}`;
      card.style.cursor = unlocked ? 'pointer' : 'not-allowed';
      card.innerHTML = `
        <div class="power-card-head">
          <span>${f.icon}</span>
          <span style="color:${f.color}">${f.name}</span>
          <span style="margin-left:auto;font-size:10px;color:${equipped ? '#4ade80' : '#f5b942'}">
            ${equipped ? 'EQUIPPED' : unlocked ? 'CLICK TO EQUIP' : 'LOCKED'}
          </span>
        </div>
        <div class="power-card-desc" style="margin-bottom:6px;">${f.effectDesc}</div>
        <div style="font-size:11px;color:${unlocked ? '#86efac' : '#fca5a5'};">
          ${unlocked ? 'Achievement Completed ✓' : `Unlock: ${f.unlockConditionDesc}`}
        </div>
      `;
      if (unlocked) {
        card.onclick = () => {
          const next = equipped ? null : f.id;
          this.saveData.equippedFist = next;
          this.actions.onEquipFist(next);
          this.renderFistsGrid();
        };
      }
      grid.appendChild(card);
    });
  }

  public rebuildPowerHotbar(player: Player): void {
    this.powerHotbar.innerHTML = '';
    // Show up to 10 unlocked powers in the HUD hotbar, keeping equipped power always visible
    const unlockedList = POWERS.filter((p) => this.saveData.unlockedPowers.includes(p.id));
    const displayList = unlockedList.slice(0, 10);
    if (!displayList.some((p) => p.id === player.selectedPower)) {
      const sel = POWER_MAP[player.selectedPower];
      if (sel) displayList[0] = sel;
    }

    displayList.forEach((p, idx) => {
      const slot = document.createElement('div');
      slot.className = `power-slot ${player.selectedPower === p.id ? 'active' : ''}`;
      slot.dataset.powerId = p.id;
      slot.title = `${p.name} (${p.energyCost} Energy)`;
      slot.innerHTML = `
        <span class="power-slot-key">${idx === 9 ? 0 : idx + 1}</span>
        <span class="power-slot-icon">${p.icon}</span>
        <div class="power-slot-cd hidden"></div>
      `;
      slot.onclick = () => this.actions.onSelectPower(p.id);
      this.powerHotbar.appendChild(slot);
    });
  }

  public updateHUD(player: Player, levelNum: number, levelTitle: string, waveLabel: string, enemyCount: number, boss: Enemy | null): void {
    this.hpFill.style.width = `${(player.hp / player.maxHp) * 100}%`;
    this.hpText.textContent = `${player.hp} / ${player.maxHp}`;
    this.energyFill.style.width = `${(player.energy / player.maxEnergy) * 100}%`;
    this.energyText.textContent = `${Math.floor(player.energy)} / ${player.maxEnergy}`;

    const wDef = WEAPON_MAP[player.activeWeapon];
    const thumbEl = document.getElementById('weapon-hud-thumb') as HTMLImageElement;
    if (thumbEl) {
      const src = getWeaponPreviewDataUrl(player.activeWeapon);
      if (src && thumbEl.src !== src) thumbEl.src = src;
    }
    document.getElementById('weapon-hud-name')!.textContent = wDef?.name || 'Katana';
    const ammoEl = document.getElementById('weapon-hud-ammo')!;
    if (wDef?.isFirearm) {
      ammoEl.classList.remove('hidden');
      ammoEl.textContent = `${player.shotgunAmmo} / ${player.shotgunReserve}`;
    } else {
      ammoEl.classList.add('hidden');
    }

    this.levelTitle.textContent = `LEVEL ${levelNum} — ${levelTitle}`;
    this.waveInfo.textContent = boss && boss.state !== 'dead' ? `${waveLabel} • ACTIVE BOSS` : `${waveLabel} • ACTIVE: ${enemyCount}`;

    if (boss && boss.state !== 'dead') {
      this.bossHud.classList.remove('hidden');
      this.bossHudName.textContent = boss.name;
      this.bossHpFill.style.width = `${(boss.hp / boss.maxHp) * 100}%`;
    } else {
      this.bossHud.classList.add('hidden');
    }

    if (player.comboHits >= 2) {
      this.comboDisplay.classList.remove('hidden');
      this.comboCount.textContent = String(player.comboHits);
    } else {
      this.comboDisplay.classList.add('hidden');
    }

    const pills: string[] = [];
    if (player.equippedFist) pills.push(`${FIST_MAP[player.equippedFist].icon} ${FIST_MAP[player.equippedFist].name}`);
    if (player.flamePunchTimer > 0) pills.push(`🔥 FLAME ${player.flamePunchTimer.toFixed(0)}s`);
    if (player.superStrengthTimer > 0) pills.push(`💪 STRENGTH ${player.superStrengthTimer.toFixed(0)}s`);
    if (player.bloodRageTimer > 0) pills.push(`🩸 RAGE ${player.bloodRageTimer.toFixed(0)}s`);
    if (player.lightningSpeedTimer > 0) pills.push(`💨 SPEED ${player.lightningSpeedTimer.toFixed(0)}s`);
    if (player.energyShieldTimer > 0) pills.push(`🛡️ SHIELD ${player.energyShieldTimer.toFixed(0)}s`);
    if (player.bloodMoonTimer > 0) pills.push(`🌑 BLOOD MOON ${player.bloodMoonTimer.toFixed(0)}s`);
    if (player.slowTimer > 0) pills.push(`❄️ SLOWED ${player.slowTimer.toFixed(0)}s`);
    this.statusEffects.innerHTML = pills.map((t) => `<span class="status-pill">${t}</span>`).join('');

    this.powerHotbar.querySelectorAll('.power-slot').forEach((slotEl) => {
      const el = slotEl as HTMLElement;
      const id = el.dataset.powerId as PowerId;
      el.classList.toggle('active', player.selectedPower === id);
      const cdEl = el.querySelector('.power-slot-cd')!;
      const cd = player.cooldowns[id];
      if (cd > 0.05) {
        cdEl.classList.remove('hidden');
        cdEl.textContent = cd.toFixed(0);
      } else {
        cdEl.classList.add('hidden');
      }
    });
  }

  public showDamageFlash(): void {
    this.damageVignette.classList.add('hit');
    window.setTimeout(() => this.damageVignette.classList.remove('hit'), 180);
  }

  public showBossBanner(name: string): void {
    this.bossBannerName.textContent = name;
    this.bossBanner.classList.remove('hidden');
    this.bossBanner.style.animation = 'none';
    void this.bossBanner.offsetWidth;
    this.bossBanner.style.animation = '';
    window.setTimeout(() => this.bossBanner.classList.add('hidden'), 3200);
  }

  public spawnFloatingNumber(worldPos: THREE.Vector3, camera: THREE.Camera, text: string, kind: 'normal' | 'crit' | 'player-hit' | 'power' = 'normal'): void {
    const projected = worldPos.clone().project(camera);
    if (projected.z > 1) return;
    const x = (projected.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-projected.y * 0.5 + 0.5) * window.innerHeight;

    const div = document.createElement('div');
    div.className = `float-dmg ${kind}`;
    div.textContent = text;
    div.style.left = `${x}px`;
    div.style.top = `${y}px`;
    this.floatingLayer.appendChild(div);
    window.setTimeout(() => div.remove(), 850);
  }

  public showLevelComplete(telemetry: CombatTelemetry, reward: LevelRewardResult): void {
    document.getElementById('comp-level-badge')!.textContent = `LEVEL ${telemetry.level} COMPLETED`;
    document.getElementById('comp-grade')!.textContent = reward.performance.grade;
    document.getElementById('comp-score')!.textContent = `${reward.performance.score} / 100`;
    document.getElementById('comp-enemies')!.textContent = String(telemetry.ghostsDefeated);
    document.getElementById('comp-time')!.textContent = this.formatTime(telemetry.timeTakenSec);
    document.getElementById('comp-dmg')!.textContent = String(telemetry.damageReceived);
    document.getElementById('comp-hp')!.textContent = `${telemetry.remainingHp} / ${telemetry.maxHp}`;
    document.getElementById('comp-combo')!.textContent = String(telemetry.bestCombo);
    document.getElementById('comp-acc')!.textContent = `${reward.performance.accuracy}%`;

    const rewardEl = document.getElementById('comp-reward')!;
    if (reward.guaranteedPower) {
      const p = POWER_MAP[reward.guaranteedPower];
      rewardEl.textContent = `${p.icon} ${p.name}`;
    } else {
      rewardEl.textContent = `✨ +${reward.shardsEarned} Spirit Shards (All 20 Powers Unlocked)`;
    }

    const bonusRow = document.getElementById('comp-bonus-row')!;
    const bonusEl = document.getElementById('comp-bonus')!;
    if (reward.bonusPower) {
      const bp = POWER_MAP[reward.bonusPower];
      bonusEl.textContent = `${bp.icon} ${bp.name} (Bonus!)`;
      bonusRow.classList.remove('hidden');
    } else {
      bonusRow.classList.add('hidden');
    }

    const fistBox = document.getElementById('fist-reveal-box')!;
    if (reward.unlockedFist) {
      const f = FIST_MAP[reward.unlockedFist];
      document.getElementById('fist-reveal-name')!.textContent = `${f.icon} ${f.name}`;
      document.getElementById('fist-reveal-desc')!.textContent = f.effectDesc;
      const equipBtn = document.getElementById('btn-equip-revealed-fist')!;
      equipBtn.textContent = 'EQUIP NOW';
      equipBtn.onclick = () => {
        this.saveData.equippedFist = f.id;
        this.actions.onEquipFist(f.id);
        equipBtn.textContent = 'EQUIPPED ✓';
      };
      fistBox.classList.remove('hidden');
      this.showScreen('complete');
      this.startFistPreview(f.color);
    } else {
      fistBox.classList.add('hidden');
      this.showScreen('complete');
    }
  }

  private startFistPreview(colorHex: string): void {
    this.stopFistPreview();
    const canvas = document.getElementById('fist-preview-canvas') as HTMLCanvasElement;
    if (!canvas) return;
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    renderer.setSize(140, 140, false);
    this.fistPreviewRenderer = renderer;

    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(45, 1, 0.1, 20);
    cam.position.set(0, 0.1, 2.2);

    scene.add(new THREE.AmbientLight('#ffffff', 0.8));
    const dir = new THREE.DirectionalLight(colorHex, 2.4);
    dir.position.set(2, 2, 2);
    scene.add(dir);

    const fistGroup = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: new THREE.Color(colorHex).multiplyScalar(0.35),
      metalness: 0.72,
      roughness: 0.25
    });
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.55, 0.35), mat);
    fistGroup.add(palm);
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.32, 8), mat);
      f.position.set(-0.15 + i * 0.1, 0.35, 0.05);
      f.rotation.x = 0.55;
      fistGroup.add(f);
    }
    const thumb = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.26, 8), mat);
    thumb.position.set(0.26, 0.1, 0.14);
    thumb.rotation.set(0.3, 0, -0.6);
    fistGroup.add(thumb);
    scene.add(fistGroup);

    const animate = () => {
      fistGroup.rotation.y += 0.03;
      fistGroup.rotation.x = Math.sin(performance.now() * 0.002) * 0.15;
      renderer.render(scene, cam);
      this.fistPreviewAnimId = requestAnimationFrame(animate);
    };
    animate();
  }

  private stopFistPreview(): void {
    if (this.fistPreviewAnimId !== null) {
      cancelAnimationFrame(this.fistPreviewAnimId);
      this.fistPreviewAnimId = null;
    }
    if (this.fistPreviewRenderer) {
      this.fistPreviewRenderer.dispose();
      this.fistPreviewRenderer = null;
    }
  }

  public showFinalVictory(enemiesDefeated: number, elapsedSec: number): void {
    document.getElementById('vic-enemies')!.textContent = String(enemiesDefeated);
    document.getElementById('vic-time')!.textContent = this.formatTime(elapsedSec);
    this.showScreen('victory');
  }

  private formatTime(sec: number): string {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  }
}
