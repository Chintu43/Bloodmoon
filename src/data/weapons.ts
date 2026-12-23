import { WeaponDef, WeaponId } from '../types/game';

export const WEAPONS: WeaponDef[] = [
  {
    id: 'katana',
    unlockLevel: 1,
    name: 'Katana',
    shortName: 'KATANA',
    type: 'Melee',
    icon: '⚔️',
    color: '#e2e8f0',
    damage: 26,
    speedMult: 1.2,
    range: 3.1,
    coneDot: 0.25,
    knockback: 4.5,
    specialDesc: 'Fast, precise slashing attacks. Free starting weapon.'
  },
  {
    id: 'dual_daggers',
    unlockLevel: 2,
    name: 'Dual Daggers',
    shortName: 'DAGGERS',
    type: 'Melee',
    icon: '🗡️',
    color: '#94a3b8',
    damage: 21,
    speedMult: 1.55,
    range: 2.45,
    coneDot: 0.3,
    knockback: 3.2,
    dualWield: true,
    specialDesc: 'Ultra-fast short-range twin strikes.'
  },
  {
    id: 'battle_axe',
    unlockLevel: 3,
    name: 'Battle Axe',
    shortName: 'AXE',
    type: 'Melee',
    icon: '🪓',
    color: '#cbd5e1',
    damage: 44,
    speedMult: 0.82,
    range: 3.05,
    coneDot: 0.1,
    knockback: 9.0,
    specialDesc: 'Slower, crushing overhead & cleaving blows.'
  },
  {
    id: 'twin_blades',
    unlockLevel: 4,
    name: 'Twin Blades',
    shortName: 'TWIN',
    type: 'Melee',
    icon: '⚔️',
    color: '#38bdf8',
    damage: 29,
    speedMult: 1.35,
    range: 2.9,
    coneDot: 0.2,
    knockback: 5.0,
    dualWield: true,
    specialDesc: 'Fluid consecutive dual-blade combo slashes.'
  },
  {
    id: 'war_hammer',
    unlockLevel: 5,
    name: 'War Hammer',
    shortName: 'HAMMER',
    type: 'Melee',
    icon: '🔨',
    color: '#f59e0b',
    damage: 48,
    speedMult: 0.78,
    range: 3.0,
    coneDot: 0.15,
    knockback: 13.5,
    specialDesc: 'Massive blunt impact with heavy knockback.'
  },
  {
    id: 'compact_shotgun',
    unlockLevel: 6,
    name: 'Compact Shotgun',
    shortName: 'SHOTGUN',
    type: 'Firearm',
    icon: '🔫',
    color: '#fb923c',
    damage: 54,
    speedMult: 1.0,
    range: 12.0,
    coneDot: 0.55,
    knockback: 10.5,
    isFirearm: true,
    maxMag: 6,
    maxReserve: 12,
    specialDesc: 'Only firearm. Short-range buckshot blast with limited ammo (6+12).'
  },
  {
    id: 'spear',
    unlockLevel: 7,
    name: 'Spear',
    shortName: 'SPEAR',
    type: 'Melee',
    icon: '🔱',
    color: '#67e8f9',
    damage: 35,
    speedMult: 1.1,
    range: 4.5,
    coneDot: 0.45,
    knockback: 6.5,
    specialDesc: 'Long-range piercing thrusts that keep ghosts at bay.'
  },
  {
    id: 'scythe',
    unlockLevel: 8,
    name: 'Scythe',
    shortName: 'SCYTHE',
    type: 'Melee',
    icon: '🌙',
    color: '#c084fc',
    damage: 42,
    speedMult: 0.95,
    range: 3.85,
    coneDot: -0.15,
    knockback: 7.5,
    specialDesc: 'Wide reaping arcs hitting multiple surrounding ghosts.'
  },
  {
    id: 'dual_swords',
    unlockLevel: 9,
    name: 'Dual Swords',
    shortName: 'SWORDS',
    type: 'Melee',
    icon: '⚔️',
    color: '#f43f5e',
    damage: 39,
    speedMult: 1.3,
    range: 3.2,
    coneDot: 0.15,
    knockback: 6.0,
    dualWield: true,
    specialDesc: 'Relentless high-speed dual sword combinations.'
  },
  {
    id: 'blood_moon_blade',
    unlockLevel: 10,
    name: 'Blood Moon Blade',
    shortName: 'BM BLADE',
    type: 'Legendary Melee',
    icon: '🩸',
    color: '#ff1e2d',
    damage: 62,
    speedMult: 1.15,
    range: 3.65,
    coneDot: 0.05,
    knockback: 11.0,
    specialDesc: 'Legendary crimson greatsword. Heavy hits unleash a Blood Moon wave.'
  }
];

export const WEAPON_MAP: Record<WeaponId, WeaponDef> = WEAPONS.reduce(
  (acc, w) => {
    acc[w.id] = w;
    return acc;
  },
  {} as Record<WeaponId, WeaponDef>
);

export function getWeaponForLevel(level: number): WeaponDef {
  return WEAPONS.find((w) => w.unlockLevel === level) || WEAPONS[0];
}
