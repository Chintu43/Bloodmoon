import * as THREE from 'three';
import { EnemyType } from '../types/game';

export type EnemyAnimName = 'idle' | 'move' | 'attack' | 'hit' | 'death';

export class EnemyModel {
  public root = new THREE.Group();
  public mixer: THREE.AnimationMixer;
  public actions: Record<EnemyAnimName, THREE.AnimationAction>;
  public currentAnim: EnemyAnimName = 'idle';
  private disposables: Array<{ dispose: () => void }> = [];
  private bodyMat: THREE.MeshStandardMaterial;
  private shroudMat: THREE.MeshStandardMaterial;
  private hitFlashTimer = 0;
  private baseEmissive: THREE.Color;
  private ragStrips: THREE.Mesh[] = [];

  constructor(type: EnemyType, scale = 1, accentColor?: string, isBoss = false) {
    const palette: Record<EnemyType, { skin: string; glow: string; cloth: string; eye: string }> = {
      shadow_ghost: { skin: '#4b5563', glow: '#64748b', cloth: '#1e2430', eye: '#a5f3fc' },
      screamer: { skin: '#cbd5e1', glow: '#c084fc', cloth: '#2e1b3b', eye: '#f0abfc' },
      phantom_warrior: { skin: '#64748b', glow: '#38bdf8', cloth: '#1e293b', eye: '#7dd3fc' },
      blood_wraith: { skin: '#7f1d1d', glow: '#ef4444', cloth: '#2a080c', eye: '#ff3b45' },
      soul_reaper: { skin: '#334155', glow: '#a855f7', cloth: '#0f0a18', eye: '#ff2e3a' }
    };

    const pal = palette[type];
    const mainGlow = accentColor ?? pal.glow;
    this.baseEmissive = new THREE.Color(mainGlow).multiplyScalar(isBoss ? 0.5 : 0.34);

    const faceTex = this.createGhostFaceTexture(pal.skin, pal.eye, type === 'screamer');
    const ragTex = this.createTatteredClothTexture(pal.cloth, mainGlow);
    this.disposables.push(faceTex, ragTex);

    this.bodyMat = new THREE.MeshStandardMaterial({
      color: pal.skin,
      emissive: this.baseEmissive.clone(),
      roughness: 0.45,
      metalness: 0.12,
      transparent: true,
      opacity: 0.88
    });

    const faceMat = new THREE.MeshStandardMaterial({
      map: faceTex,
      emissive: new THREE.Color(mainGlow).multiplyScalar(0.28),
      roughness: 0.5,
      transparent: true,
      opacity: 0.94
    });

    this.shroudMat = new THREE.MeshStandardMaterial({
      map: ragTex,
      color: pal.cloth,
      emissive: new THREE.Color(mainGlow).multiplyScalar(0.18),
      roughness: 0.85,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.82
    });

    const armorMat = new THREE.MeshStandardMaterial({
      color: '#2c3340',
      emissive: new THREE.Color(mainGlow).multiplyScalar(0.15),
      roughness: 0.4,
      metalness: 0.72
    });

    const eyeMat = new THREE.MeshBasicMaterial({ color: pal.eye });
    this.disposables.push(this.bodyMat, faceMat, this.shroudMat, armorMat, eyeMat);

    const addPart = (
      parent: THREE.Object3D,
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      pos: [number, number, number],
      rot: [number, number, number] = [0, 0, 0]
    ): THREE.Mesh => {
      this.disposables.push(geo);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(...pos);
      m.rotation.set(...rot);
      m.castShadow = true;
      parent.add(m);
      return m;
    };

    const makeLathe = (pts: Array<[number, number]>, segs = 12) =>
      new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), segs);

    // Floating Humanoid Root
    const body = new THREE.Group();
    body.name = 'body';
    body.position.set(0, 1.15, 0);
    this.root.add(body);

    // Gaunt Human Ribcage & Torso
    const torsoGeo = makeLathe([
      [0.1, -0.1],
      [0.12, 0.08],
      [0.19, 0.28],
      [0.21, 0.4],
      [0.11, 0.47]
    ], 14);
    torsoGeo.scale(1.12, 1, 0.72);
    addPart(body, torsoGeo, this.bodyMat, [0, 0, 0]);

    // Wispy Smoky Lower Tail / Tattered Shroud (no solid cone!)
    const wispGeo = makeLathe([
      [0.03, -0.95],
      [0.09, -0.65],
      [0.18, -0.35],
      [0.16, -0.05]
    ], 12);
    addPart(body, wispGeo, this.shroudMat, [0, 0, 0]);

    // 6 Torn Floating Rag Strips around waist
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const stripGeo = new THREE.PlaneGeometry(0.16, 0.85, 1, 4);
      const strip = addPart(
        body,
        stripGeo,
        this.shroudMat,
        [Math.cos(angle) * 0.17, -0.38, Math.sin(angle) * 0.14],
        [0.12, -angle + Math.PI / 2, 0]
      );
      this.ragStrips.push(strip);
    }

    // Damaged Ancient Armor for Phantom Warrior or Bosses
    if (type === 'phantom_warrior' || isBoss) {
      addPart(body, new THREE.BoxGeometry(0.36, 0.26, 0.24), armorMat, [0, 0.28, 0]);
      addPart(body, new THREE.SphereGeometry(0.11, 10, 8), armorMat, [-0.24, 0.4, 0], [0, 0, 0.3]).scale.set(1.2, 0.7, 1);
      addPart(body, new THREE.SphereGeometry(0.11, 10, 8), armorMat, [0.24, 0.4, 0], [0, 0, -0.3]).scale.set(1.2, 0.7, 1);
    }

    // Sculpted Disturbing Ghost Head
    const head = new THREE.Group();
    head.name = 'head';
    head.position.set(0, 0.5, 0);
    body.add(head);

    addPart(head, new THREE.CylinderGeometry(0.048, 0.06, 0.1, 10), this.bodyMat, [0, 0.03, 0]);
    const craniumGeo = new THREE.SphereGeometry(0.125, 18, 16);
    craniumGeo.scale(0.84, 1.12, 0.96);
    addPart(head, craniumGeo, faceMat, [0, 0.17, 0.01], [0, -Math.PI / 2, 0]);

    // Glowing sunken eyes
    addPart(head, new THREE.SphereGeometry(0.018, 8, 8), eyeMat, [-0.042, 0.185, 0.105]);
    addPart(head, new THREE.SphereGeometry(0.018, 8, 8), eyeMat, [0.042, 0.185, 0.105]);

    // Torn Hood / Flowing Banshee Hair / Boss Crown
    if (type === 'screamer') {
      for (let i = -2; i <= 2; i++) {
        addPart(head, new THREE.BoxGeometry(0.05, 0.36, 0.04), this.shroudMat, [i * 0.04, 0.14, -0.09], [0.25, 0, i * 0.1]);
      }
    } else if (type === 'soul_reaper' || isBoss) {
      const hoodGeo = new THREE.SphereGeometry(0.145, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62);
      addPart(head, hoodGeo, this.shroudMat, [0, 0.18, -0.02], [-0.28, 0, 0]);
      if (isBoss) {
        // Jagged Phantom King Crown / Horns
        for (let c = -1; c <= 1; c++) {
          addPart(head, new THREE.ConeGeometry(0.032, 0.22, 5), eyeMat, [c * 0.075, 0.33, 0.02], [0, 0, -c * 0.25]);
        }
      }
    }

    // Long Articulated Arms & Clawed Hands with 5 Fingers
    const armScale = type === 'soul_reaper' ? 1.25 : 1.0;
    const buildGhostArm = (name: string, sign: number) => {
      const arm = new THREE.Group();
      arm.name = name;
      arm.position.set(sign * 0.24, 0.4, 0);
      body.add(arm);

      const upperGeo = makeLathe([[0.04, -0.28 * armScale], [0.052, 0]], 8);
      addPart(arm, upperGeo, this.bodyMat, [0, 0, 0]);
      const foreGeo = makeLathe([[0.028, -0.28 * armScale], [0.042, 0]], 8);
      addPart(arm, foreGeo, this.bodyMat, [0, -0.28 * armScale, 0], [-0.25, 0, 0]);

      // Clawed Hand with 5 bony fingers
      const handY = -0.55 * armScale;
      addPart(arm, new THREE.BoxGeometry(0.04, 0.06, 0.055), this.bodyMat, [0, handY, 0.06]);
      for (let f = 0; f < 5; f++) {
        const fz = 0.035 + (f - 2) * 0.014;
        addPart(arm, new THREE.CylinderGeometry(0.005, 0.002, 0.085, 5), this.bodyMat, [0, handY - 0.06, fz], [-0.3, 0, 0]);
      }
      return arm;
    };

    buildGhostArm('armL', -1);
    buildGhostArm('armR', 1);

    // Subtle supernatural glow ring under ghost for clear visibility
    const glowGeo = new THREE.RingGeometry(0.45, 0.72, 24);
    glowGeo.rotateX(-Math.PI / 2);
    const glowMat = new THREE.MeshBasicMaterial({
      color: mainGlow,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: isBoss ? 0.65 : 0.35
    });
    this.disposables.push(glowGeo, glowMat);
    const glowRing = new THREE.Mesh(glowGeo, glowMat);
    glowRing.position.y = 0.05;
    this.root.add(glowRing);

    this.root.scale.setScalar(scale);
    this.mixer = new THREE.AnimationMixer(this.root);
    this.actions = this.buildClips(body.position.y);
    this.actions.idle.play();
  }

  private createGhostFaceTexture(skinHex: string, eyeHex: string, isScreamer: boolean): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;

    ctx.fillStyle = skinHex;
    ctx.fillRect(0, 0, 256, 256);

    // Gaunt sunken cheekbones
    ctx.fillStyle = 'rgba(10, 10, 18, 0.45)';
    ctx.beginPath();
    ctx.ellipse(90, 155, 18, 28, 0.2, 0, Math.PI * 2);
    ctx.ellipse(166, 155, 18, 28, -0.2, 0, Math.PI * 2);
    ctx.fill();

    // Deep dark hollow eye sockets
    [102, 154].forEach((ex) => {
      ctx.fillStyle = '#07050a';
      ctx.beginPath();
      ctx.ellipse(ex, 118, 15, 11, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = eyeHex;
      ctx.beginPath();
      ctx.arc(ex, 118, 4.5, 0, Math.PI * 2);
      ctx.fill();
    });

    // Skeletal nasal cavity
    ctx.fillStyle = '#0d0912';
    ctx.beginPath();
    ctx.moveTo(128, 128);
    ctx.lineTo(120, 148);
    ctx.lineTo(136, 148);
    ctx.closePath();
    ctx.fill();

    // Distorted screaming or stitched mouth
    ctx.fillStyle = '#050308';
    ctx.beginPath();
    ctx.ellipse(128, 178, isScreamer ? 20 : 16, isScreamer ? 24 : 9, 0, 0, Math.PI * 2);
    ctx.fill();

    return new THREE.CanvasTexture(c);
  }

  private createTatteredClothTexture(clothHex: string, glowHex: string): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = clothHex;
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = i % 3 === 0 ? glowHex : 'rgba(0,0,0,0.45)';
      ctx.globalAlpha = i % 3 === 0 ? 0.14 : 0.4;
      ctx.fillRect(Math.random() * 128, Math.random() * 128, 3, 22 + Math.random() * 35);
    }
    ctx.globalAlpha = 1;
    return new THREE.CanvasTexture(c);
  }

  private qTrack(node: string, times: number[], eulers: Array<[number, number, number]>): THREE.QuaternionKeyframeTrack {
    const values: number[] = [];
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    for (const [x, y, z] of eulers) {
      e.set(x, y, z, 'XYZ');
      q.setFromEuler(e);
      values.push(q.x, q.y, q.z, q.w);
    }
    return new THREE.QuaternionKeyframeTrack(`${node}.quaternion`, times, values);
  }

  private pTrack(node: string, times: number[], positions: Array<[number, number, number]>): THREE.VectorKeyframeTrack {
    const values: number[] = [];
    for (const p of positions) values.push(p[0], p[1], p[2]);
    return new THREE.VectorKeyframeTrack(`${node}.position`, times, values);
  }

  private makeClip(name: string, duration: number, tracks: THREE.KeyframeTrack[], loop = true): THREE.AnimationAction {
    const clip = new THREE.AnimationClip(name, duration, tracks);
    const action = this.mixer.clipAction(clip);
    if (!loop) {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
    }
    return action;
  }

  private buildClips(baseY: number): Record<EnemyAnimName, THREE.AnimationAction> {
    const idle = this.makeClip('idle', 1.6, [
      this.pTrack('body', [0, 0.8, 1.6], [[0, baseY, 0], [0, baseY + 0.14, 0], [0, baseY, 0]]),
      this.qTrack('armL', [0, 0.8, 1.6], [[-0.25, 0, 0.18], [-0.45, 0, 0.28], [-0.25, 0, 0.18]]),
      this.qTrack('armR', [0, 0.8, 1.6], [[-0.25, 0, -0.18], [-0.45, 0, -0.28], [-0.25, 0, -0.18]])
    ]);

    const move = this.makeClip('move', 0.75, [
      this.pTrack('body', [0, 0.37, 0.75], [[0, baseY, 0], [0, baseY + 0.16, 0], [0, baseY, 0]]),
      this.qTrack('body', [0, 0.75], [[0.22, 0, 0], [0.22, 0, 0]]),
      this.qTrack('armL', [0, 0.37, 0.75], [[-0.95, 0, 0.15], [-0.65, 0, 0.25], [-0.95, 0, 0.15]]),
      this.qTrack('armR', [0, 0.37, 0.75], [[-0.65, 0, -0.25], [-0.95, 0, -0.15], [-0.65, 0, -0.25]])
    ]);

    const attack = this.makeClip('attack', 0.55, [
      this.qTrack('body', [0, 0.22, 0.55], [[-0.18, 0, 0], [0.42, 0, 0], [0, 0, 0]]),
      this.qTrack('armL', [0, 0.22, 0.55], [[-0.5, 0, 0.3], [-1.75, 0, 0.1], [-0.3, 0, 0.18]]),
      this.qTrack('armR', [0, 0.22, 0.55], [[-0.5, 0, -0.3], [-1.75, 0, -0.1], [-0.3, 0, -0.18]])
    ], false);

    const hit = this.makeClip('hit', 0.3, [
      this.qTrack('body', [0, 0.14, 0.3], [[0, 0, 0], [-0.45, 0.28, 0], [0, 0, 0]])
    ], false);

    const death = this.makeClip('death', 0.85, [
      this.pTrack('body', [0, 0.85], [[0, baseY, 0], [0, 0.12, 0]]),
      this.qTrack('body', [0, 0.85], [[0, 0, 0], [-1.45, 0.3, 0]])
    ], false);

    return { idle, move, attack, hit, death };
  }

  public playAnim(name: EnemyAnimName, fade = 0.12): void {
    const next = this.actions[name];
    const prev = this.actions[this.currentAnim];
    if (this.currentAnim === name && next.isRunning()) return;
    next.reset();
    next.fadeIn(fade);
    next.play();
    if (prev && prev !== next) prev.fadeOut(fade);
    this.currentAnim = name;
  }

  public triggerHitFlash(): void {
    this.hitFlashTimer = 0.14;
    this.bodyMat.emissive.set('#ffffff');
  }

  public update(dt: number): void {
    this.mixer.update(dt);
    const t = performance.now() * 0.004;
    this.ragStrips.forEach((s, i) => {
      s.rotation.x = 0.12 + Math.sin(t + i) * 0.15;
    });
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer -= dt;
      if (this.hitFlashTimer <= 0) {
        this.bodyMat.emissive.copy(this.baseEmissive);
      }
    }
  }

  public dispose(): void {
    this.mixer.stopAllAction();
    this.disposables.forEach((d) => d.dispose());
  }
}
