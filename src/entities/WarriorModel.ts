import * as THREE from 'three';
import { FistId, WeaponId } from '../types/game';
import { WEAPON_MAP } from '../data/weapons';
import { buildWeaponMesh } from './WeaponMesh';
import { modelCache } from '../assets/ModelLoader';

export type WarriorAnimName =
  | 'idle'
  | 'walk'
  | 'run'
  | 'turnLeft'
  | 'turnRight'
  | 'jump'
  | 'leftPunch'
  | 'rightPunch'
  | 'heavyPunch'
  | 'frontKick'
  | 'roundhouseKick'
  | 'dodge'
  | 'block'
  | 'hit'
  | 'death'
  | 'castPower';

export class WarriorModel {
  public root = new THREE.Group();
  public mixer: THREE.AnimationMixer;
  public actions: Record<WarriorAnimName, THREE.AnimationAction>;
  public currentAnim: WarriorAnimName = 'idle';
  public isGlbLoaded = false;

  public flameFistL!: THREE.Mesh;
  public flameFistR!: THREE.Mesh;
  public lightningLegR!: THREE.Mesh;
  public energyShieldMesh: THREE.Mesh;
  public strengthAuraMesh: THREE.Mesh;
  public bloodMoonAuraMesh: THREE.Mesh;

  private fallbackGroup = new THREE.Group();
  private glbRoot: THREE.Object3D | null = null;
  private fistShellsL: THREE.Mesh[] = [];
  private fistShellsR: THREE.Mesh[] = [];
  private fistAuraL!: THREE.Mesh;
  private fistAuraR!: THREE.Mesh;
  private handMatL!: THREE.MeshStandardMaterial;
  private handMatR!: THREE.MeshStandardMaterial;
  private fistGlowMat!: THREE.MeshBasicMaterial;
  private equippedFist: FistId | null = null;
  private equippedWeapon: WeaponId = 'katana';
  private weaponMountR = new THREE.Group();
  private weaponMountL = new THREE.Group();
  private weaponDrawTimer = 0;
  private nameTagSprite: THREE.Sprite | null = null;

  private disposables: Array<{ dispose: () => void }> = [];

  constructor() {
    const faceTex = this.createFaceTexture();
    const skinTex = this.createSkinTexture();
    const shirtTex = this.createClothTexture('#1c212b', '#2b3240');
    const pantsTex = this.createClothTexture('#17181d', '#24262e');
    this.disposables.push(faceTex, skinTex, shirtTex, pantsTex);

    const faceMat = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.62, metalness: 0.04 });
    const skinMat = new THREE.MeshStandardMaterial({ map: skinTex, roughness: 0.65, metalness: 0.04 });
    const hairMat = new THREE.MeshStandardMaterial({ color: '#161210', roughness: 0.85 });
    const shirtMat = new THREE.MeshStandardMaterial({ map: shirtTex, roughness: 0.78, metalness: 0.08 });
    const pantsMat = new THREE.MeshStandardMaterial({ map: pantsTex, roughness: 0.82, metalness: 0.06 });
    const leatherMat = new THREE.MeshStandardMaterial({ color: '#1c1412', roughness: 0.6, metalness: 0.18 });
    const metalMat = new THREE.MeshStandardMaterial({ color: '#555b66', roughness: 0.35, metalness: 0.75 });
    this.disposables.push(faceMat, skinMat, hairMat, shirtMat, pantsMat, leatherMat, metalMat);

    const addPart = (
      parent: THREE.Object3D,
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      pos: [number, number, number],
      rot: [number, number, number] = [0, 0, 0],
      castShadow = true
    ): THREE.Mesh => {
      this.disposables.push(geo);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(...pos);
      m.rotation.set(...rot);
      m.castShadow = castShadow;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };

    const makeLathe = (points: Array<[number, number]>, segs = 14) =>
      new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segs);

    // Hips / Pelvis (center y = 0.96) inside fallbackGroup
    this.root.add(this.fallbackGroup);
    const hips = new THREE.Group();
    hips.name = 'hips';
    hips.position.set(0, 0.96, 0);
    this.fallbackGroup.add(hips);

    const pelvisGeo = makeLathe([[0.12, -0.09], [0.18, -0.02], [0.17, 0.08], [0.14, 0.12]], 14);
    pelvisGeo.scale(1.12, 1, 0.78);
    addPart(hips, pelvisGeo, pantsMat, [0, 0, 0]);
    // Tactical belt + buckle
    addPart(hips, new THREE.CylinderGeometry(0.185, 0.185, 0.055, 14), leatherMat, [0, 0.085, 0]).scale.set(1.08, 1, 0.8);
    addPart(hips, new THREE.BoxGeometry(0.065, 0.05, 0.03), metalMat, [0, 0.085, 0.155]);

    // Spine & Sculpted Muscular Chest
    const spine = new THREE.Group();
    spine.name = 'spine';
    spine.position.set(0, 0.11, 0);
    hips.add(spine);

    const torsoGeo = makeLathe([
      [0.14, 0],
      [0.155, 0.12],
      [0.2, 0.28],
      [0.22, 0.39],
      [0.14, 0.46]
    ], 16);
    torsoGeo.scale(1.15, 1, 0.72);
    addPart(spine, torsoGeo, shirtMat, [0, 0, 0]);
    // Tactical chest harness straps
    addPart(spine, new THREE.BoxGeometry(0.045, 0.42, 0.28), leatherMat, [-0.11, 0.24, 0], [0, 0, 0.08]);
    addPart(spine, new THREE.BoxGeometry(0.045, 0.42, 0.28), leatherMat, [0.11, 0.24, 0], [0, 0, -0.08]);

    // Neck & Realistic Human Head
    const head = new THREE.Group();
    head.name = 'head';
    head.position.set(0, 0.47, 0);
    spine.add(head);

    // Neck
    addPart(head, new THREE.CylinderGeometry(0.055, 0.068, 0.11, 12), skinMat, [0, 0.04, 0]);

    // Cranium + sculpted jawline (rotated so face texture front points +Z)
    const headGeo = new THREE.SphereGeometry(0.118, 20, 18);
    headGeo.scale(0.86, 1.06, 0.95);
    addPart(head, headGeo, faceMat, [0, 0.175, 0.01], [0, -Math.PI / 2, 0]);
    // Nose bridge
    addPart(head, new THREE.ConeGeometry(0.016, 0.042, 6), skinMat, [0, 0.165, 0.12], [Math.PI * 0.4, 0, 0]);
    // Ears
    addPart(head, new THREE.SphereGeometry(0.024, 8, 8), skinMat, [-0.1, 0.17, 0]).scale.set(0.45, 1.1, 0.75);
    addPart(head, new THREE.SphereGeometry(0.024, 8, 8), skinMat, [0.1, 0.17, 0]).scale.set(0.45, 1.1, 0.75);

    // Detailed Hairstyle (layered crown + swept front strands + sideburns + back)
    const hairCapGeo = new THREE.SphereGeometry(0.125, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.56);
    hairCapGeo.scale(0.9, 1.05, 0.99);
    addPart(head, hairCapGeo, hairMat, [0, 0.192, -0.005], [-0.18, 0, 0]);
    // Individual sculpted hair strands across brow & sides
    for (let s = -3; s <= 3; s++) {
      const sx = s * 0.022;
      const sz = 0.088 - Math.abs(s) * 0.012;
      addPart(head, new THREE.ConeGeometry(0.016, 0.085, 5), hairMat, [sx, 0.255, sz], [0.55, s * 0.1, s * 0.12]);
    }
    // Sideburns
    addPart(head, new THREE.BoxGeometry(0.02, 0.07, 0.035), hairMat, [-0.095, 0.17, 0.02]);
    addPart(head, new THREE.BoxGeometry(0.02, 0.07, 0.035), hairMat, [0.095, 0.17, 0.02]);
    // Back hair layer
    addPart(head, new THREE.CylinderGeometry(0.095, 0.085, 0.12, 10), hairMat, [0, 0.15, -0.05]);

    // Arms with muscular upper/forearms, gloves, and 5 fingers
    const buildArm = (side: 'L' | 'R', sign: number) => {
      const shoulder = new THREE.Group();
      shoulder.name = `shoulder${side}`;
      shoulder.position.set(sign * 0.255, 0.4, 0);
      spine.add(shoulder);

      // Deltoid + sleeve
      addPart(shoulder, new THREE.SphereGeometry(0.072, 12, 10), shirtMat, [0, -0.01, 0]);
      const upperArmGeo = makeLathe([[0.052, -0.27], [0.062, -0.14], [0.065, 0]], 10);
      addPart(shoulder, upperArmGeo, skinMat, [0, 0, 0]);
      // Short tactical sleeve
      addPart(shoulder, new THREE.CylinderGeometry(0.068, 0.064, 0.12, 10), shirtMat, [0, -0.06, 0]);

      const forearm = new THREE.Group();
      forearm.name = `forearm${side}`;
      forearm.position.set(0, -0.27, 0);
      shoulder.add(forearm);

      const forearmGeo = makeLathe([[0.036, -0.24], [0.052, -0.08], [0.05, 0]], 10);
      addPart(forearm, forearmGeo, skinMat, [0, 0, 0]);
      // Wrist wrap
      addPart(forearm, new THREE.CylinderGeometry(0.042, 0.04, 0.07, 10), leatherMat, [0, -0.21, 0]);

      // Hand + 5 fingers (with customizable Legendary Fist gauntlet & aura)
      const hand = new THREE.Group();
      hand.position.set(0, -0.26, 0);
      forearm.add(hand);

      const hMat = new THREE.MeshStandardMaterial({ color: '#1c1412', roughness: 0.52, metalness: 0.25 });
      this.disposables.push(hMat);
      if (side === 'L') this.handMatL = hMat;
      else this.handMatR = hMat;

      const palm = addPart(hand, new THREE.BoxGeometry(0.048, 0.072, 0.064), hMat, [0, -0.025, 0]);
      // Reinforced knuckle plate (visible on legendary fists)
      const knuckle = addPart(hand, new THREE.BoxGeometry(0.056, 0.026, 0.072), hMat, [0, -0.052, 0.004]);
      if (side === 'L') this.fistShellsL.push(palm, knuckle);
      else this.fistShellsR.push(palm, knuckle);

      // 4 fingers
      for (let f = 0; f < 4; f++) {
        const fz = -0.022 + f * 0.015;
        const finger = addPart(hand, new THREE.CylinderGeometry(0.0075, 0.0062, 0.048, 6), hMat, [0, -0.072, fz], [0, 0, sign * 0.12]);
        if (side === 'L') this.fistShellsL.push(finger);
        else this.fistShellsR.push(finger);
      }
      // Thumb
      const thumb = addPart(hand, new THREE.CylinderGeometry(0.0085, 0.007, 0.042, 6), hMat, [-sign * 0.02, -0.04, 0.034], [0.4, 0, -sign * 0.35]);
      if (side === 'L') this.fistShellsL.push(thumb);
      else this.fistShellsR.push(thumb);

      return { shoulder, forearm, hand };
    };

    const armL = buildArm('L', -1);
    const armR = buildArm('R', 1);

    // Flame Punch VFX
    const flameGeo = new THREE.SphereGeometry(0.11, 10, 10);
    const flameMat = new THREE.MeshBasicMaterial({
      color: '#ff6a00',
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending
    });
    this.disposables.push(flameGeo, flameMat);
    this.flameFistL = new THREE.Mesh(flameGeo, flameMat);
    this.flameFistR = new THREE.Mesh(flameGeo, flameMat);
    this.flameFistL.position.y = -0.04;
    this.flameFistR.position.y = -0.04;
    this.flameFistL.visible = false;
    this.flameFistR.visible = false;
    armL.hand.add(this.flameFistL);
    armR.hand.add(this.flameFistR);
    armL.hand.add(this.weaponMountL);
    armR.hand.add(this.weaponMountR);

    // Legendary Fist Energy Aura (attached to hands)
    const fistAuraGeo = new THREE.SphereGeometry(0.095, 12, 10);
    this.fistGlowMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending
    });
    this.disposables.push(fistAuraGeo, this.fistGlowMat);
    this.fistAuraL = new THREE.Mesh(fistAuraGeo, this.fistGlowMat);
    this.fistAuraR = new THREE.Mesh(fistAuraGeo, this.fistGlowMat);
    this.fistAuraL.position.y = -0.045;
    this.fistAuraR.position.y = -0.045;
    this.fistAuraL.visible = false;
    this.fistAuraR.visible = false;
    armL.hand.add(this.fistAuraL);
    armR.hand.add(this.fistAuraR);

    // Legs (Combat trousers + knee pads + tactical boots)
    const buildLeg = (side: 'L' | 'R', sign: number) => {
      const thigh = new THREE.Group();
      thigh.name = `thigh${side}`;
      thigh.position.set(sign * 0.105, -0.05, 0);
      hips.add(thigh);

      const thighGeo = makeLathe([[0.068, -0.42], [0.088, -0.18], [0.092, 0]], 12);
      addPart(thigh, thighGeo, pantsMat, [0, 0, 0]);
      // Tactical thigh holster/strap
      addPart(thigh, new THREE.CylinderGeometry(0.088, 0.086, 0.05, 10), leatherMat, [0, -0.16, 0]);

      const shin = new THREE.Group();
      shin.name = `shin${side}`;
      shin.position.set(0, -0.42, 0);
      thigh.add(shin);

      // Knee pad
      addPart(shin, new THREE.SphereGeometry(0.065, 8, 8), leatherMat, [0, 0.01, 0.025]).scale.set(0.9, 0.9, 0.6);
      const shinGeo = makeLathe([[0.048, -0.38], [0.068, -0.14], [0.066, 0]], 12);
      addPart(shin, shinGeo, pantsMat, [0, 0, 0]);
      // Combat boot shaft + foot + sole
      addPart(shin, new THREE.CylinderGeometry(0.056, 0.054, 0.16, 10), leatherMat, [0, -0.33, 0]);
      addPart(shin, new THREE.BoxGeometry(0.095, 0.075, 0.21), leatherMat, [0, -0.44, 0.045]);

      return { thigh, shin };
    };

    buildLeg('L', -1);
    const legR = buildLeg('R', 1);

    // Lightning Kick aura on right leg
    const lLegGeo = new THREE.CylinderGeometry(0.11, 0.09, 0.45, 10);
    const lLegMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending
    });
    this.disposables.push(lLegGeo, lLegMat);
    this.lightningLegR = new THREE.Mesh(lLegGeo, lLegMat);
    this.lightningLegR.position.set(0, -0.22, 0);
    this.lightningLegR.visible = false;
    legR.shin.add(this.lightningLegR);

    // Energy Shield Aura
    const shieldGeo = new THREE.SphereGeometry(1.18, 22, 18);
    const shieldMat = new THREE.MeshBasicMaterial({
      color: '#22d3ee',
      transparent: true,
      opacity: 0.24,
      wireframe: true
    });
    this.energyShieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
    this.energyShieldMesh.position.set(0, 1.0, 0);
    this.energyShieldMesh.visible = false;
    this.root.add(this.energyShieldMesh);

    // Super Strength Aura
    const strGeo = new THREE.RingGeometry(0.62, 0.92, 24);
    strGeo.rotateX(-Math.PI / 2);
    const strMat = new THREE.MeshBasicMaterial({
      color: '#ef4444',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.55
    });
    this.strengthAuraMesh = new THREE.Mesh(strGeo, strMat);
    this.strengthAuraMesh.position.set(0, 0.06, 0);
    this.strengthAuraMesh.visible = false;
    this.root.add(this.strengthAuraMesh);

    // Blood Moon Power Aura
    const bmGeo = new THREE.RingGeometry(0.85, 1.3, 28);
    bmGeo.rotateX(-Math.PI / 2);
    const bmMat = new THREE.MeshBasicMaterial({
      color: '#ff1e2d',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72
    });
    this.bloodMoonAuraMesh = new THREE.Mesh(bmGeo, bmMat);
    this.bloodMoonAuraMesh.position.set(0, 0.08, 0);
    this.bloodMoonAuraMesh.visible = false;
    this.root.add(this.bloodMoonAuraMesh);

    this.disposables.push(shieldGeo, shieldMat, strGeo, strMat, bmGeo, bmMat);

    this.mixer = new THREE.AnimationMixer(this.fallbackGroup);
    this.actions = this.buildClips();
    this.actions.idle.play();
    this.loadRealGlbWarrior();
  }

  private async loadRealGlbWarrior(): Promise<void> {
    try {
      const { scene, animations } = await modelCache.instantiate('/models/vinish_soldier.glb');
      const box = new THREE.Box3().setFromObject(scene);
      const size = new THREE.Vector3();
      box.getSize(size);
      const targetHeight = 1.78;
      const scale = size.y > 0.01 ? targetHeight / size.y : 1;
      scene.scale.setScalar(scale);

      const scaledBox = new THREE.Box3().setFromObject(scene);
      scene.position.y -= scaledBox.min.y;

      this.fallbackGroup.visible = false;
      this.glbRoot = scene;
      this.root.add(scene);

      // Attach Flame Fist, Legendary Fist Aura & Lightning Leg to real skeleton bones
      const handL = scene.getObjectByName('Hand_L');
      const handR = scene.getObjectByName('Hand_R');
      const shinR = scene.getObjectByName('LowerLeg_R');
      if (handL) {
        handL.add(this.flameFistL);
        handL.add(this.fistAuraL);
        handL.add(this.weaponMountL);
      }
      if (handR) {
        handR.add(this.flameFistR);
        handR.add(this.fistAuraR);
        handR.add(this.weaponMountR);
      }
      if (shinR) {
        shinR.add(this.lightningLegR);
      }

      // Build mixer on the real GLB skeleton with native Idle/Walk/Run + skeletal combat clips
      this.mixer.stopAllAction();
      this.mixer = new THREE.AnimationMixer(scene);
      this.actions = this.buildGlbClips(animations);
      this.actions[this.currentAnim]?.play();
      this.isGlbLoaded = true;
      this.setEquippedFist(this.equippedFist);
      this.setEquippedWeapon(this.equippedWeapon);
    } catch {
      // Keep fallback procedural warrior if GLB fails
    }
  }

  private buildGlbClips(nativeClips: THREE.AnimationClip[]): Record<WarriorAnimName, THREE.AnimationAction> {
    const findNative = (name: string, fallbackDur: number, tracks: THREE.KeyframeTrack[]) => {
      const found = nativeClips.find((c) => c.name.toLowerCase() === name.toLowerCase());
      if (found) return this.mixer.clipAction(found);
      return this.makeClip(name, fallbackDur, tracks, true);
    };

    const idle = findNative('Idle', 1.6, []);
    const walk = findNative('Walk', 0.8, []);
    const run = findNative('Run', 0.55, []);
    const turnLeft = this.makeClip('turnLeft', 0.4, [
      this.qTrack('Spine', [0, 0.4], [[0.06, 0.16, 0.06], [0.06, 0.16, 0.06]])
    ]);
    const turnRight = this.makeClip('turnRight', 0.4, [
      this.qTrack('Spine', [0, 0.4], [[0.06, -0.16, -0.06], [0.06, -0.16, -0.06]])
    ]);

    const jump = this.makeClip('jump', 0.6, [
      this.qTrack('UpperLeg_L', [0, 0.6], [[-0.5, 0, 0], [-0.5, 0, 0]]),
      this.qTrack('LowerLeg_L', [0, 0.6], [[0.8, 0, 0], [0.8, 0, 0]]),
      this.qTrack('UpperArm_L', [0, 0.6], [[0, 0, 1.2], [0, 0, 1.2]]),
      this.qTrack('UpperArm_R', [0, 0.6], [[0, 0, -1.2], [0, 0, -1.2]])
    ]);

    const leftPunch = this.makeClip('leftPunch', 0.34, [
      this.qTrack('Chest', [0, 0.14, 0.34], [[0.05, 0, 0], [0.15, -0.48, 0], [0.05, 0, 0]]),
      this.qTrack('UpperArm_L', [0, 0.14, 0.34], [[0, 0, 0.4], [-1.45, 0.2, 0.2], [0, 0, 0.4]]),
      this.qTrack('LowerArm_L', [0, 0.14, 0.34], [[-1.1, 0, 0], [-0.08, 0, 0], [-0.8, 0, 0]])
    ], false);

    const rightPunch = this.makeClip('rightPunch', 0.36, [
      this.qTrack('Chest', [0, 0.15, 0.36], [[0.05, 0, 0], [0.15, 0.5, 0], [0.05, 0, 0]]),
      this.qTrack('UpperArm_R', [0, 0.15, 0.36], [[0, 0, -0.4], [-1.5, -0.2, -0.2], [0, 0, -0.4]]),
      this.qTrack('LowerArm_R', [0, 0.15, 0.36], [[-1.1, 0, 0], [-0.08, 0, 0], [-0.8, 0, 0]])
    ], false);

    const heavyPunch = this.makeClip('heavyPunch', 0.5, [
      this.qTrack('Chest', [0, 0.15, 0.28, 0.5], [[0, -0.35, 0], [0.22, 0.65, 0], [0.25, 0.72, 0], [0.05, 0, 0]]),
      this.qTrack('UpperArm_R', [0, 0.15, 0.28, 0.5], [[0.3, 0, -0.4], [-1.55, -0.2, -0.1], [-1.5, -0.2, -0.1], [0, 0, -0.4]]),
      this.qTrack('LowerArm_R', [0, 0.15, 0.28, 0.5], [[-1.2, 0, 0], [-0.05, 0, 0], [-0.05, 0, 0], [-0.6, 0, 0]])
    ], false);

    const frontKick = this.makeClip('frontKick', 0.44, [
      this.qTrack('Spine', [0, 0.2, 0.44], [[0, 0, 0], [-0.2, -0.15, 0], [0, 0, 0]]),
      this.qTrack('UpperLeg_R', [0, 0.2, 0.44], [[0, 0, 0], [-1.45, 0, 0], [0, 0, 0]]),
      this.qTrack('LowerLeg_R', [0, 0.1, 0.22, 0.44], [[0, 0, 0], [1.1, 0, 0], [0.06, 0, 0], [0, 0, 0]])
    ], false);

    const roundhouseKick = this.makeClip('roundhouseKick', 0.56, [
      this.qTrack('Hips', [0, 0.28, 0.56], [[0, 0, 0], [0, 1.35, 0], [0, 0, 0]]),
      this.qTrack('UpperLeg_R', [0, 0.28, 0.56], [[0, 0, 0], [-1.3, 0, -0.55], [0, 0, 0]]),
      this.qTrack('LowerLeg_R', [0, 0.28, 0.56], [[0, 0, 0], [0.08, 0, 0], [0, 0, 0]])
    ], false);

    const dodge = this.makeClip('dodge', 0.42, [
      this.qTrack('Spine', [0, 0.21, 0.42], [[0.15, 0, 0], [0.75, 0, 0], [0.1, 0, 0]])
    ], false);

    const block = this.makeClip('block', 0.4, [
      this.qTrack('UpperArm_L', [0, 0.4], [[-1.1, 0.4, 0.2], [-1.1, 0.4, 0.2]]),
      this.qTrack('LowerArm_L', [0, 0.4], [[-1.3, 0, 0], [-1.3, 0, 0]]),
      this.qTrack('UpperArm_R', [0, 0.4], [[-1.1, -0.4, -0.2], [-1.1, -0.4, -0.2]]),
      this.qTrack('LowerArm_R', [0, 0.4], [[-1.3, 0, 0], [-1.3, 0, 0]])
    ]);

    const hit = this.makeClip('hit', 0.32, [
      this.qTrack('Spine', [0, 0.14, 0.32], [[0, 0, 0], [-0.4, 0.2, 0], [0, 0, 0]])
    ], false);

    const death = this.makeClip('death', 0.9, [
      this.qTrack('Hips', [0, 0.5, 0.9], [[0, 0, 0], [-0.85, 0, 0], [-1.52, 0, 0]])
    ], false);

    const castPower = this.makeClip('castPower', 0.48, [
      this.qTrack('UpperArm_L', [0, 0.2, 0.48], [[-0.4, 0, 0.2], [-2.1, 0, 0.4], [-1.1, 0, 0.2]]),
      this.qTrack('UpperArm_R', [0, 0.2, 0.48], [[-0.4, 0, -0.2], [-2.1, 0, -0.4], [-1.1, 0, -0.2]])
    ], false);

    return {
      idle, walk, run, turnLeft, turnRight, jump,
      leftPunch, rightPunch, heavyPunch, frontKick, roundhouseKick,
      dodge, block, hit, death, castPower
    };
  }

  private createFaceTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d')!;

    // Natural skin base with warm/cool undertone gradient
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#dba685');
    grad.addColorStop(0.55, '#cb9271');
    grad.addColorStop(1, '#a87154');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Subtle skin pores & natural micro-texture
    for (let i = 0; i < 1600; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(95, 52, 34, 0.08)' : 'rgba(255, 224, 198, 0.07)';
      ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
    }

    // Cheekbone & jawline shading + light stubble
    ctx.fillStyle = 'rgba(65, 38, 28, 0.16)';
    ctx.beginPath();
    ctx.ellipse(180, 290, 42, 30, 0.2, 0, Math.PI * 2);
    ctx.ellipse(332, 290, 42, 30, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(42, 28, 22, 0.14)';
    ctx.fillRect(0, 355, 512, 157);

    // Detailed Eyebrows with hair strokes
    ctx.strokeStyle = '#1b120e';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(168, 202);
    ctx.quadraticCurveTo(202, 196, 232, 212);
    ctx.moveTo(344, 202);
    ctx.quadraticCurveTo(310, 196, 280, 212);
    ctx.stroke();

    // Realistic Eyes (eyelid crease, sclera, iris, pupil, catchlight)
    [206, 306].forEach((ex) => {
      // Upper eyelid crease
      ctx.strokeStyle = 'rgba(85, 45, 30, 0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(ex, 238, 24, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();

      // Sclera
      ctx.fillStyle = '#f2efec';
      ctx.beginPath();
      ctx.ellipse(ex, 236, 20, 10, 0, 0, Math.PI * 2);
      ctx.fill();

      // Iris
      ctx.fillStyle = '#4a3525';
      ctx.beginPath();
      ctx.arc(ex, 236, 9, 0, Math.PI * 2);
      ctx.fill();

      // Pupil
      ctx.fillStyle = '#0a0706';
      ctx.beginPath();
      ctx.arc(ex, 236, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // Eye catchlight
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex - 2.5, 233.5, 2, 0, Math.PI * 2);
      ctx.fill();

      // Eyelashes
      ctx.strokeStyle = '#18100c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(ex, 236, 20, 10, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
    });

    // Nose bridge & nostrils
    ctx.fillStyle = 'rgba(115, 68, 46, 0.34)';
    ctx.beginPath();
    ctx.ellipse(256, 282, 13, 28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(60, 32, 22, 0.5)';
    ctx.beginPath();
    ctx.arc(244, 306, 4, 0, Math.PI * 2);
    ctx.arc(268, 306, 4, 0, Math.PI * 2);
    ctx.fill();

    // Detailed Lips & Mouth
    ctx.fillStyle = '#995449';
    ctx.beginPath();
    ctx.ellipse(256, 348, 28, 8.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#522822';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(228, 348);
    ctx.lineTo(284, 348);
    ctx.stroke();

    // Subtle warrior scar on left cheek
    ctx.strokeStyle = 'rgba(145, 58, 52, 0.55)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(182, 264);
    ctx.lineTo(198, 302);
    ctx.stroke();

    return new THREE.CanvasTexture(c);
  }

  private createSkinTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#c89171';
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 450; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,220,195,0.07)' : 'rgba(90,50,35,0.07)';
      ctx.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
    }
    return new THREE.CanvasTexture(c);
  }

  private createClothTexture(base: string, accent: string): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 128, 128);
    // Fabric weave + stitching lines
    ctx.fillStyle = accent;
    for (let y = 0; y < 128; y += 4) {
      ctx.fillRect(0, y, 128, 1);
    }
    for (let x = 0; x < 128; x += 4) {
      ctx.fillRect(x, 0, 1, 128);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(64, 0);
    ctx.lineTo(64, 128);
    ctx.stroke();
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    return tex;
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

  private buildClips(): Record<WarriorAnimName, THREE.AnimationAction> {
    const idle = this.makeClip('idle', 1.8, [
      this.pTrack('hips', [0, 0.9, 1.8], [[0, 0.96, 0], [0, 0.985, 0], [0, 0.96, 0]]),
      this.qTrack('spine', [0, 0.9, 1.8], [[0.04, 0, 0], [0.075, 0, 0], [0.04, 0, 0]]),
      this.qTrack('shoulderL', [0, 0.9, 1.8], [[-0.25, 0, 0.18], [-0.3, 0, 0.2], [-0.25, 0, 0.18]]),
      this.qTrack('forearmL', [0, 1.8], [[-0.65, 0, 0], [-0.65, 0, 0]]),
      this.qTrack('shoulderR', [0, 0.9, 1.8], [[-0.25, 0, -0.18], [-0.3, 0, -0.2], [-0.25, 0, -0.18]]),
      this.qTrack('forearmR', [0, 1.8], [[-0.65, 0, 0], [-0.65, 0, 0]]),
      this.qTrack('thighL', [0, 1.8], [[-0.04, 0, 0.04], [-0.04, 0, 0.04]]),
      this.qTrack('thighR', [0, 1.8], [[0.04, 0, -0.04], [0.04, 0, -0.04]]),
      this.qTrack('shinL', [0, 1.8], [[0.06, 0, 0], [0.06, 0, 0]]),
      this.qTrack('shinR', [0, 1.8], [[0.06, 0, 0], [0.06, 0, 0]])
    ]);

    const walk = this.makeClip('walk', 0.8, [
      this.pTrack('hips', [0, 0.2, 0.4, 0.6, 0.8], [[0, 0.95, 0], [0, 0.985, 0], [0, 0.95, 0], [0, 0.985, 0], [0, 0.95, 0]]),
      this.qTrack('spine', [0, 0.8], [[0.08, 0, 0], [0.08, 0, 0]]),
      this.qTrack('thighL', [0, 0.4, 0.8], [[0.45, 0, 0], [-0.45, 0, 0], [0.45, 0, 0]]),
      this.qTrack('shinL', [0, 0.4, 0.8], [[0.1, 0, 0], [0.5, 0, 0], [0.1, 0, 0]]),
      this.qTrack('thighR', [0, 0.4, 0.8], [[-0.45, 0, 0], [0.45, 0, 0], [-0.45, 0, 0]]),
      this.qTrack('shinR', [0, 0.4, 0.8], [[0.5, 0, 0], [0.1, 0, 0], [0.5, 0, 0]]),
      this.qTrack('shoulderL', [0, 0.4, 0.8], [[-0.38, 0, 0.12], [0.32, 0, 0.12], [-0.38, 0, 0.12]]),
      this.qTrack('shoulderR', [0, 0.4, 0.8], [[0.32, 0, -0.12], [-0.38, 0, -0.12], [0.32, 0, -0.12]]),
      this.qTrack('forearmL', [0, 0.8], [[-0.5, 0, 0], [-0.5, 0, 0]]),
      this.qTrack('forearmR', [0, 0.8], [[-0.5, 0, 0], [-0.5, 0, 0]])
    ]);

    const run = this.makeClip('run', 0.52, [
      this.pTrack('hips', [0, 0.13, 0.26, 0.39, 0.52], [[0, 0.92, 0], [0, 1.01, 0], [0, 0.92, 0], [0, 1.01, 0], [0, 0.92, 0]]),
      this.qTrack('spine', [0, 0.52], [[0.24, 0, 0], [0.24, 0, 0]]),
      this.qTrack('thighL', [0, 0.26, 0.52], [[0.85, 0, 0], [-0.75, 0, 0], [0.85, 0, 0]]),
      this.qTrack('shinL', [0, 0.26, 0.52], [[0.15, 0, 0], [1.1, 0, 0], [0.15, 0, 0]]),
      this.qTrack('thighR', [0, 0.26, 0.52], [[-0.75, 0, 0], [0.85, 0, 0], [-0.75, 0, 0]]),
      this.qTrack('shinR', [0, 0.26, 0.52], [[1.1, 0, 0], [0.15, 0, 0], [1.1, 0, 0]]),
      this.qTrack('shoulderL', [0, 0.26, 0.52], [[-0.85, 0, 0.14], [0.75, 0, 0.14], [-0.85, 0, 0.14]]),
      this.qTrack('shoulderR', [0, 0.26, 0.52], [[0.75, 0, -0.14], [-0.85, 0, -0.14], [0.75, 0, -0.14]]),
      this.qTrack('forearmL', [0, 0.52], [[-1.1, 0, 0], [-1.1, 0, 0]]),
      this.qTrack('forearmR', [0, 0.52], [[-1.1, 0, 0], [-1.1, 0, 0]])
    ]);

    const turnLeft = this.makeClip('turnLeft', 0.4, [
      this.qTrack('spine', [0, 0.4], [[0.08, 0.18, 0.08], [0.08, 0.18, 0.08]])
    ]);
    const turnRight = this.makeClip('turnRight', 0.4, [
      this.qTrack('spine', [0, 0.4], [[0.08, -0.18, -0.08], [0.08, -0.18, -0.08]])
    ]);

    const jump = this.makeClip('jump', 0.6, [
      this.qTrack('spine', [0, 0.6], [[0.14, 0, 0], [0.14, 0, 0]]),
      this.qTrack('thighL', [0, 0.6], [[-0.55, 0, 0], [-0.55, 0, 0]]),
      this.qTrack('shinL', [0, 0.6], [[0.85, 0, 0], [0.85, 0, 0]]),
      this.qTrack('thighR', [0, 0.6], [[-0.25, 0, 0], [-0.25, 0, 0]]),
      this.qTrack('shinR', [0, 0.6], [[0.45, 0, 0], [0.45, 0, 0]]),
      this.qTrack('shoulderL', [0, 0.6], [[-1.9, 0, 0.35], [-1.9, 0, 0.35]]),
      this.qTrack('shoulderR', [0, 0.6], [[-1.9, 0, -0.35], [-1.9, 0, -0.35]])
    ]);

    const leftPunch = this.makeClip('leftPunch', 0.34, [
      this.qTrack('spine', [0, 0.14, 0.34], [[0.1, 0, 0], [0.18, -0.48, 0], [0.05, 0, 0]]),
      this.qTrack('shoulderL', [0, 0.14, 0.34], [[-0.3, 0, 0.2], [-1.52, 0.15, 0.1], [-0.3, 0, 0.2]]),
      this.qTrack('forearmL', [0, 0.14, 0.34], [[-1.2, 0, 0], [-0.05, 0, 0], [-0.8, 0, 0]]),
      this.qTrack('shoulderR', [0, 0.14, 0.34], [[-0.5, 0, -0.2], [0.2, 0, -0.25], [-0.3, 0, -0.2]])
    ], false);

    const rightPunch = this.makeClip('rightPunch', 0.36, [
      this.qTrack('spine', [0, 0.15, 0.36], [[0.1, 0, 0], [0.18, 0.5, 0], [0.05, 0, 0]]),
      this.qTrack('shoulderR', [0, 0.15, 0.36], [[-0.3, 0, -0.2], [-1.55, -0.15, -0.1], [-0.3, 0, -0.2]]),
      this.qTrack('forearmR', [0, 0.15, 0.36], [[-1.2, 0, 0], [-0.05, 0, 0], [-0.8, 0, 0]]),
      this.qTrack('shoulderL', [0, 0.15, 0.36], [[-0.5, 0, 0.2], [0.2, 0, 0.25], [-0.3, 0, 0.2]])
    ], false);

    const heavyPunch = this.makeClip('heavyPunch', 0.5, [
      this.qTrack('spine', [0, 0.15, 0.28, 0.5], [[0, -0.35, 0], [0.25, 0.65, 0], [0.28, 0.72, 0], [0.05, 0, 0]]),
      this.qTrack('shoulderR', [0, 0.15, 0.28, 0.5], [[0.3, 0, -0.3], [-1.62, -0.2, -0.08], [-1.55, -0.2, -0.08], [-0.3, 0, -0.2]]),
      this.qTrack('forearmR', [0, 0.15, 0.28, 0.5], [[-1.3, 0, 0], [-0.05, 0, 0], [-0.05, 0, 0], [-0.6, 0, 0]])
    ], false);

    const frontKick = this.makeClip('frontKick', 0.44, [
      this.qTrack('spine', [0, 0.2, 0.44], [[0, 0, 0], [-0.22, -0.2, 0], [0, 0, 0]]),
      this.qTrack('thighR', [0, 0.2, 0.44], [[0, 0, 0], [-1.45, 0, 0], [0, 0, 0]]),
      this.qTrack('shinR', [0, 0.1, 0.22, 0.44], [[0, 0, 0], [1.2, 0, 0], [0.05, 0, 0], [0, 0, 0]]),
      this.qTrack('shoulderL', [0, 0.2, 0.44], [[-0.4, 0, 0.3], [-0.8, 0, 0.4], [-0.3, 0, 0.2]])
    ], false);

    const roundhouseKick = this.makeClip('roundhouseKick', 0.56, [
      this.qTrack('hips', [0, 0.28, 0.56], [[0, 0, 0], [0, 1.45, 0], [0, 0, 0]]),
      this.qTrack('spine', [0, 0.28, 0.56], [[0, 0, 0], [-0.25, 0.4, -0.28], [0, 0, 0]]),
      this.qTrack('thighR', [0, 0.28, 0.56], [[0, 0, 0], [-1.35, 0, -0.6], [0, 0, 0]]),
      this.qTrack('shinR', [0, 0.28, 0.56], [[0, 0, 0], [0.08, 0, 0], [0, 0, 0]])
    ], false);

    const dodge = this.makeClip('dodge', 0.42, [
      this.pTrack('hips', [0, 0.21, 0.42], [[0, 0.96, 0], [0, 0.65, 0], [0, 0.96, 0]]),
      this.qTrack('spine', [0, 0.21, 0.42], [[0.2, 0, 0], [0.85, 0, 0], [0.1, 0, 0]]),
      this.qTrack('thighL', [0, 0.21, 0.42], [[0, 0, 0], [-0.9, 0, 0], [0, 0, 0]]),
      this.qTrack('thighR', [0, 0.21, 0.42], [[0, 0, 0], [0.7, 0, 0], [0, 0, 0]])
    ], false);

    const block = this.makeClip('block', 0.4, [
      this.qTrack('spine', [0, 0.4], [[0.15, 0, 0], [0.15, 0, 0]]),
      this.qTrack('shoulderL', [0, 0.4], [[-1.15, 0.45, 0.25], [-1.15, 0.45, 0.25]]),
      this.qTrack('forearmL', [0, 0.4], [[-1.35, 0, 0], [-1.35, 0, 0]]),
      this.qTrack('shoulderR', [0, 0.4], [[-1.15, -0.45, -0.25], [-1.15, -0.45, -0.25]]),
      this.qTrack('forearmR', [0, 0.4], [[-1.35, 0, 0], [-1.35, 0, 0]])
    ]);

    const hit = this.makeClip('hit', 0.32, [
      this.qTrack('spine', [0, 0.14, 0.32], [[0, 0, 0], [-0.45, 0.2, 0], [0, 0, 0]]),
      this.qTrack('head', [0, 0.14, 0.32], [[0, 0, 0], [-0.35, 0, 0], [0, 0, 0]])
    ], false);

    const death = this.makeClip('death', 0.9, [
      this.pTrack('hips', [0, 0.5, 0.9], [[0, 0.96, 0], [0, 0.5, 0], [0, 0.18, 0]]),
      this.qTrack('hips', [0, 0.5, 0.9], [[0, 0, 0], [-0.9, 0, 0], [-1.52, 0, 0]]),
      this.qTrack('shoulderL', [0, 0.9], [[0, 0, 0.3], [-0.4, 0, 0.9]]),
      this.qTrack('shoulderR', [0, 0.9], [[0, 0, -0.3], [-0.4, 0, -0.9]])
    ], false);

    const castPower = this.makeClip('castPower', 0.48, [
      this.qTrack('spine', [0, 0.2, 0.48], [[0, 0, 0], [-0.2, 0, 0], [0.1, 0, 0]]),
      this.qTrack('shoulderL', [0, 0.2, 0.48], [[-0.4, 0, 0.2], [-2.2, 0, 0.5], [-1.3, 0, 0.2]]),
      this.qTrack('shoulderR', [0, 0.2, 0.48], [[-0.4, 0, -0.2], [-2.2, 0, -0.5], [-1.3, 0, -0.2]])
    ], false);

    return {
      idle,
      walk,
      run,
      turnLeft,
      turnRight,
      jump,
      leftPunch,
      rightPunch,
      heavyPunch,
      frontKick,
      roundhouseKick,
      dodge,
      block,
      hit,
      death,
      castPower
    };
  }

  public playAnim(name: WarriorAnimName, fade = 0.12): void {
    const next = this.actions[name];
    const prev = this.actions[this.currentAnim];
    if (this.currentAnim === name && next.isRunning()) return;
    next.reset();
    next.fadeIn(fade);
    next.play();
    if (prev && prev !== next) {
      prev.fadeOut(fade);
    }
    this.currentAnim = name;
  }

  public setEquippedFist(fist: FistId | null): void {
    this.equippedFist = fist;
    const configs: Record<FistId, { color: string; emissive: string; metal: number; rough: number; glow: string; scale: number }> = {
      titan_fist: { color: '#64748b', emissive: '#334155', metal: 0.88, rough: 0.25, glow: '#cbd5e1', scale: 1.18 },
      inferno_fist: { color: '#7c2d12', emissive: '#ea580c', metal: 0.5, rough: 0.35, glow: '#ff6a00', scale: 1.1 },
      thunder_fist: { color: '#0c4a6e', emissive: '#0284c7', metal: 0.65, rough: 0.28, glow: '#38bdf8', scale: 1.1 },
      shadow_fist: { color: '#1e1b4b', emissive: '#6b21a8', metal: 0.4, rough: 0.55, glow: '#a855f7', scale: 1.12 },
      blood_moon_fist: { color: '#450a0a', emissive: '#dc2626', metal: 0.72, rough: 0.22, glow: '#ff1e2d', scale: 1.2 }
    };

    if (!fist) {
      [this.handMatL, this.handMatR].forEach((m) => {
        m.color.set('#1c1412');
        m.emissive.set('#000000');
        m.metalness = 0.25;
        m.roughness = 0.52;
      });
      this.fistShellsL.forEach((s) => s.scale.setScalar(1));
      this.fistShellsR.forEach((s) => s.scale.setScalar(1));
      this.fistAuraL.visible = false;
      this.fistAuraR.visible = false;
      return;
    }

    const cfg = configs[fist];
    [this.handMatL, this.handMatR].forEach((m) => {
      m.color.set(cfg.color);
      m.emissive.set(cfg.emissive);
      m.metalness = cfg.metal;
      m.roughness = cfg.rough;
    });
    this.fistShellsL.forEach((s) => s.scale.setScalar(cfg.scale));
    this.fistShellsR.forEach((s) => s.scale.setScalar(cfg.scale));
    this.fistGlowMat.color.set(cfg.glow);
    this.fistAuraL.visible = true;
    this.fistAuraR.visible = true;
  }

  public setEquippedWeapon(weaponId: WeaponId): void {
    this.equippedWeapon = weaponId;
    this.weaponDrawTimer = 0.28;

    const clearMount = (mount: THREE.Group) => {
      while (mount.children.length > 0) {
        const child = mount.children[0];
        mount.remove(child);
      }
    };
    clearMount(this.weaponMountR);
    clearMount(this.weaponMountL);

    const def = WEAPON_MAP[weaponId];
    const rightWeapon = buildWeaponMesh(weaponId);
    // Align grip nicely in hand
    rightWeapon.rotation.set(Math.PI * 0.45, 0, 0);
    if (this.isGlbLoaded) {
      rightWeapon.scale.setScalar(1.35);
    }
    this.weaponMountR.add(rightWeapon);

    if (def?.dualWield) {
      const leftWeapon = buildWeaponMesh(weaponId);
      leftWeapon.rotation.set(Math.PI * 0.45, 0, 0);
      if (this.isGlbLoaded) {
        leftWeapon.scale.setScalar(1.35);
      }
      this.weaponMountL.add(leftWeapon);
    }
  }

  public setPlayerTag(label: string, colorHex = '#38bdf8'): void {
    if (this.nameTagSprite) {
      this.root.remove(this.nameTagSprite);
    }
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = 'rgba(10, 6, 14, 0.72)';
    ctx.fillRect(24, 10, 208, 42);
    ctx.strokeStyle = colorHex;
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 10, 208, 42);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 128, 32);

    const tex = new THREE.CanvasTexture(c);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    this.disposables.push(tex, mat);
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(0, 2.25, 0);
    sprite.scale.set(1.2, 0.3, 1);
    this.nameTagSprite = sprite;
    this.root.add(sprite);
  }

  public update(dt: number, elapsed: number): void {
    this.mixer.update(dt);
    if (this.weaponDrawTimer > 0) {
      this.weaponDrawTimer = Math.max(0, this.weaponDrawTimer - dt);
      const s = 1 - (this.weaponDrawTimer / 0.28) * 0.45;
      this.weaponMountR.scale.setScalar(s);
      this.weaponMountL.scale.setScalar(s);
    } else {
      this.weaponMountR.scale.setScalar(1);
      this.weaponMountL.scale.setScalar(1);
    }
    if (this.fistAuraL.visible) {
      const pulse = 0.92 + Math.sin(elapsed * 14) * 0.16;
      this.fistAuraL.scale.setScalar(pulse);
      this.fistAuraR.scale.setScalar(pulse);
    }
    if (this.energyShieldMesh.visible) {
      this.energyShieldMesh.rotation.y += dt * 1.8;
    }
    if (this.strengthAuraMesh.visible) {
      const s = 1 + Math.sin(elapsed * 8) * 0.08;
      this.strengthAuraMesh.scale.set(s, s, s);
    }
    if (this.bloodMoonAuraMesh.visible) {
      const s = 1 + Math.sin(elapsed * 10) * 0.1;
      this.bloodMoonAuraMesh.scale.set(s, s, s);
    }
    if (this.flameFistL.visible) {
      const s = 0.9 + Math.sin(elapsed * 18) * 0.2;
      this.flameFistL.scale.setScalar(s);
      this.flameFistR.scale.setScalar(s);
    }
  }

  public dispose(): void {
    this.mixer.stopAllAction();
    this.disposables.forEach((d) => d.dispose());
  }
}
