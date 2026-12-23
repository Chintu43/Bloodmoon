export type GraphicsQuality = 'low' | 'medium' | 'high';
export type TouchMode = 'auto' | 'on' | 'off';

export type PowerCategory = 'Elemental' | 'Energy' | 'Movement & Defense' | 'Superhuman';

export type PowerId =
  | 'flame_punch'
  | 'lightning_kick'
  | 'inferno_blast'
  | 'ice_storm'
  | 'thunder_strike'
  | 'spirit_beam'
  | 'soul_explosion'
  | 'energy_wave'
  | 'dark_nova'
  | 'meteor_impact'
  | 'teleport_dash'
  | 'shadow_step'
  | 'energy_shield'
  | 'time_freeze'
  | 'spirit_healing'
  | 'super_strength'
  | 'blood_rage'
  | 'lightning_speed'
  | 'gravity_crush'
  | 'blood_moon_ultimate';

export type WeaponId =
  | 'katana'
  | 'dual_daggers'
  | 'battle_axe'
  | 'twin_blades'
  | 'war_hammer'
  | 'compact_shotgun'
  | 'spear'
  | 'scythe'
  | 'dual_swords'
  | 'blood_moon_blade';

export interface WeaponDef {
  id: WeaponId;
  unlockLevel: number;
  name: string;
  shortName: string;
  type: 'Melee' | 'Firearm' | 'Legendary Melee';
  icon: string;
  color: string;
  damage: number;
  speedMult: number;
  range: number;
  coneDot: number;
  knockback: number;
  dualWield?: boolean;
  isFirearm?: boolean;
  maxMag?: number;
  maxReserve?: number;
  specialDesc: string;
}

export type FistId =
  | 'titan_fist'
  | 'inferno_fist'
  | 'thunder_fist'
  | 'shadow_fist'
  | 'blood_moon_fist';

export type EnemyType =
  | 'shadow_ghost'
  | 'screamer'
  | 'crawler'
  | 'phantom_warrior'
  | 'blood_wraith'
  | 'soul_reaper';

export type PerformanceGrade = 'SSS' | 'SS' | 'S' | 'A' | 'B' | 'C';

export interface PowerDef {
  id: PowerId;
  name: string;
  category: PowerCategory;
  rarity: 'common' | 'rare' | 'epic' | 'mythic';
  icon: string;
  color: string;
  energyCost: number;
  cooldown: number;
  description: string;
}

export interface FistDef {
  id: FistId;
  name: string;
  icon: string;
  color: string;
  damageBonus: number;
  knockbackBonus: number;
  effectDesc: string;
  unlockConditionDesc: string;
}

export interface WaveSpawn {
  type: EnemyType;
  count: number;
}

export interface BossConfig {
  name: string;
  baseType: EnemyType;
  hp: number;
  damage: number;
  scale: number;
  speed: number;
  color: string;
  weakness: PowerId;
  isFinalBoss?: boolean;
}

export interface LevelConfig {
  level: number;
  title: string;
  subtitle: string;
  totalGhosts: number;
  waves: WaveSpawn[][];
  hpMultiplier: number;
  dmgMultiplier: number;
  boss: BossConfig;
  fogDensity: number;
  moonIntensity: number;
}

export interface CombatTelemetry {
  level: number;
  remainingHp: number;
  maxHp: number;
  damageReceived: number;
  attacksLanded: number;
  attacksMissed: number;
  ghostsDefeated: number;
  timeTakenSec: number;
  successfulDodges: number;
  successfulBlocks: number;
  bestCombo: number;
  powersUsed: number;
}

export interface PerformanceResult {
  score: number;
  grade: PerformanceGrade;
  accuracy: number;
  bonusChance: number;
}

export interface AudioSettings {
  music: number;
  ambience: number;
  sfx: number;
  ghostVoices: number;
}

export interface SaveData {
  highestUnlockedLevel: number;
  completedLevels: number[];
  unlockedPowers: PowerId[];
  equippedPower: PowerId;
  unlockedFists: FistId[];
  equippedFist: FistId | null;
  unlockedWeapons: WeaponId[];
  equippedWeapons: WeaponId[];
  activeWeapon: WeaponId;
  shotgunAmmo: number;
  shotgunReserve: number;
  bestScore: number;
  spiritShards: number;
  graphics: GraphicsQuality;
  touchMode: TouchMode;
  audio: AudioSettings;
}
