import { LevelConfig } from '../types/game';

export const LEVELS: LevelConfig[] = [
  {
    level: 1,
    title: 'THE AWAKENING',
    subtitle: '1 Shadow Ghost • Boss: Forest Stalker',
    totalGhosts: 1,
    waves: [
      [{ type: 'shadow_ghost', count: 1 }]
    ],
    hpMultiplier: 1.0,
    dmgMultiplier: 1.0,
    fogDensity: 0.0085,
    moonIntensity: 1.75,
    boss: {
      name: 'FOREST STALKER',
      baseType: 'shadow_ghost',
      hp: 210,
      damage: 12,
      scale: 1.45,
      speed: 4.3,
      color: '#64748b',
      weakness: 'flame_punch'
    }
  },
  {
    level: 2,
    title: 'SHADOW HUNTERS',
    subtitle: '2 Shadow Ghosts • Boss: Shadow Warrior',
    totalGhosts: 2,
    waves: [
      [{ type: 'shadow_ghost', count: 2 }]
    ],
    hpMultiplier: 1.12,
    dmgMultiplier: 1.08,
    fogDensity: 0.009,
    moonIntensity: 1.8,
    boss: {
      name: 'SHADOW WARRIOR',
      baseType: 'phantom_warrior',
      hp: 300,
      damage: 15,
      scale: 1.5,
      speed: 5.0,
      color: '#818cf8',
      weakness: 'lightning_kick'
    }
  },
  {
    level: 3,
    title: 'THE SCREAMERS',
    subtitle: '3 Screamer Ghosts • Boss: Screaming Queen',
    totalGhosts: 3,
    waves: [
      [{ type: 'screamer', count: 3 }]
    ],
    hpMultiplier: 1.24,
    dmgMultiplier: 1.16,
    fogDensity: 0.0095,
    moonIntensity: 1.85,
    boss: {
      name: 'SCREAMING QUEEN',
      baseType: 'screamer',
      hp: 390,
      damage: 18,
      scale: 1.55,
      speed: 4.8,
      color: '#e879f9',
      weakness: 'soul_explosion'
    }
  },
  {
    level: 4,
    title: 'PHANTOM GUARD',
    subtitle: '4 Phantom Warriors • Boss: Ancient Warden',
    totalGhosts: 4,
    waves: [
      [{ type: 'phantom_warrior', count: 4 }]
    ],
    hpMultiplier: 1.38,
    dmgMultiplier: 1.25,
    fogDensity: 0.0095,
    moonIntensity: 1.9,
    boss: {
      name: 'ANCIENT WARDEN',
      baseType: 'phantom_warrior',
      hp: 500,
      damage: 21,
      scale: 1.65,
      speed: 5.1,
      color: '#94a3b8',
      weakness: 'super_strength'
    }
  },
  {
    level: 5,
    title: 'BLOOD MOON RISING',
    subtitle: '5 Blood Wraiths • Boss: Blood Wraith Lord',
    totalGhosts: 5,
    waves: [
      [{ type: 'blood_wraith', count: 3 }],
      [{ type: 'blood_wraith', count: 2 }]
    ],
    hpMultiplier: 1.5,
    dmgMultiplier: 1.35,
    fogDensity: 0.01,
    moonIntensity: 2.0,
    boss: {
      name: 'BLOOD WRAITH LORD',
      baseType: 'blood_wraith',
      hp: 640,
      damage: 24,
      scale: 1.7,
      speed: 5.2,
      color: '#ef4444',
      weakness: 'inferno_blast'
    }
  },
  {
    level: 6,
    title: 'THE PHANTOM ARMY',
    subtitle: '6 Supernatural Ghosts • Boss: Phantom Marshal',
    totalGhosts: 6,
    waves: [
      [{ type: 'shadow_ghost', count: 2 }, { type: 'screamer', count: 1 }],
      [{ type: 'phantom_warrior', count: 2 }, { type: 'blood_wraith', count: 1 }]
    ],
    hpMultiplier: 1.65,
    dmgMultiplier: 1.45,
    fogDensity: 0.01,
    moonIntensity: 2.05,
    boss: {
      name: 'PHANTOM MARSHAL',
      baseType: 'phantom_warrior',
      hp: 770,
      damage: 27,
      scale: 1.75,
      speed: 5.5,
      color: '#38bdf8',
      weakness: 'teleport_dash'
    }
  },
  {
    level: 7,
    title: 'CURSED TERRITORY',
    subtitle: '7 Advanced Ghosts • Boss: Crimson Reaper',
    totalGhosts: 7,
    waves: [
      [{ type: 'blood_wraith', count: 2 }, { type: 'soul_reaper', count: 2 }],
      [{ type: 'phantom_warrior', count: 2 }, { type: 'screamer', count: 1 }]
    ],
    hpMultiplier: 1.8,
    dmgMultiplier: 1.55,
    fogDensity: 0.0105,
    moonIntensity: 2.1,
    boss: {
      name: 'CRIMSON REAPER',
      baseType: 'soul_reaper',
      hp: 930,
      damage: 30,
      scale: 1.8,
      speed: 5.4,
      color: '#f43f5e',
      weakness: 'energy_shield'
    }
  },
  {
    level: 8,
    title: 'NIGHTMARE SPIRITS',
    subtitle: '8 Elite Ghosts • Boss: Nightmare Reaper',
    totalGhosts: 8,
    waves: [
      [{ type: 'soul_reaper', count: 2 }, { type: 'blood_wraith', count: 2 }],
      [{ type: 'phantom_warrior', count: 2 }, { type: 'screamer', count: 2 }]
    ],
    hpMultiplier: 1.95,
    dmgMultiplier: 1.65,
    fogDensity: 0.0105,
    moonIntensity: 2.15,
    boss: {
      name: 'NIGHTMARE REAPER',
      baseType: 'soul_reaper',
      hp: 1100,
      damage: 33,
      scale: 1.88,
      speed: 5.8,
      color: '#c084fc',
      weakness: 'thunder_strike'
    }
  },
  {
    level: 9,
    title: 'THE DEAD KINGDOM',
    subtitle: '9 Dangerous Ghosts • Boss: Undead Sovereign',
    totalGhosts: 9,
    waves: [
      [{ type: 'shadow_ghost', count: 2 }, { type: 'screamer', count: 1 }],
      [{ type: 'phantom_warrior', count: 2 }, { type: 'blood_wraith', count: 1 }],
      [{ type: 'soul_reaper', count: 3 }]
    ],
    hpMultiplier: 2.1,
    dmgMultiplier: 1.75,
    fogDensity: 0.011,
    moonIntensity: 2.2,
    boss: {
      name: 'UNDEAD SOVEREIGN',
      baseType: 'soul_reaper',
      hp: 1340,
      damage: 37,
      scale: 1.95,
      speed: 5.7,
      color: '#a855f7',
      weakness: 'dark_nova'
    }
  },
  {
    level: 10,
    title: 'THE PHANTOM KING',
    subtitle: '10 Elite Ghosts • Final Boss: Phantom King',
    totalGhosts: 10,
    waves: [
      [{ type: 'shadow_ghost', count: 2 }, { type: 'screamer', count: 2 }],
      [{ type: 'phantom_warrior', count: 2 }, { type: 'blood_wraith', count: 1 }],
      [{ type: 'soul_reaper', count: 2 }, { type: 'blood_wraith', count: 1 }]
    ],
    hpMultiplier: 2.3,
    dmgMultiplier: 1.9,
    fogDensity: 0.0115,
    moonIntensity: 2.35,
    boss: {
      name: 'PHANTOM KING',
      baseType: 'soul_reaper',
      hp: 1900,
      damage: 42,
      scale: 2.25,
      speed: 6.0,
      color: '#ff1e2d',
      weakness: 'blood_moon_ultimate',
      isFinalBoss: true
    }
  }
];
