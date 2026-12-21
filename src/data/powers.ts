import { FistDef, FistId, PowerDef, PowerId } from '../types/game';

export const POWERS: PowerDef[] = [
  // Elemental Attacks (5)
  {
    id: 'flame_punch',
    name: 'Flame Punch',
    category: 'Elemental',
    rarity: 'common',
    icon: '🔥',
    color: '#ff5722',
    energyCost: 18,
    cooldown: 5.5,
    description: 'Surrounds your fists with roaring fire for 8s, boosting punch damage by 60% and igniting ghosts.'
  },
  {
    id: 'lightning_kick',
    name: 'Lightning Kick',
    category: 'Elemental',
    rarity: 'common',
    icon: '⚡',
    color: '#38bdf8',
    energyCost: 22,
    cooldown: 5.0,
    description: 'Unleashes an electric roundhouse kick that damages, stuns, and blasts back nearby ghosts.'
  },
  {
    id: 'inferno_blast',
    name: 'Inferno Blast',
    category: 'Elemental',
    rarity: 'rare',
    icon: '💥',
    color: '#fb923c',
    energyCost: 30,
    cooldown: 7.5,
    description: 'Detonates a blazing fire explosion around you, scorching all nearby enemies.'
  },
  {
    id: 'ice_storm',
    name: 'Ice Storm',
    category: 'Elemental',
    rarity: 'rare',
    icon: '❄️',
    color: '#67e8f9',
    energyCost: 32,
    cooldown: 9.0,
    description: 'Summons a freezing vortex that damages and chills nearby ghosts, slowing them down.'
  },
  {
    id: 'thunder_strike',
    name: 'Thunder Strike',
    category: 'Elemental',
    rarity: 'epic',
    icon: '🌩️',
    color: '#60a5fa',
    energyCost: 34,
    cooldown: 8.0,
    description: 'Calls down a sky-splitting lightning bolt onto the nearest targeted ghost for heavy stun.'
  },

  // Energy Attacks (5)
  {
    id: 'spirit_beam',
    name: 'Spirit Beam',
    category: 'Energy',
    rarity: 'common',
    icon: '☄️',
    color: '#2dd4bf',
    energyCost: 24,
    cooldown: 4.5,
    description: 'Fires a concentrated spirit energy beam forward that pierces and blasts enemies.'
  },
  {
    id: 'soul_explosion',
    name: 'Soul Explosion',
    category: 'Energy',
    rarity: 'rare',
    icon: '💀',
    color: '#c084fc',
    energyCost: 40,
    cooldown: 10.5,
    description: 'Releases a circular supernatural blast around the warrior, hurling ghosts backward.'
  },
  {
    id: 'energy_wave',
    name: 'Energy Wave',
    category: 'Energy',
    rarity: 'common',
    icon: '🌊',
    color: '#34d399',
    energyCost: 26,
    cooldown: 6.0,
    description: 'Sends a sweeping crescent wave of spirit energy forward through multiple ghosts.'
  },
  {
    id: 'dark_nova',
    name: 'Dark Nova',
    category: 'Energy',
    rarity: 'epic',
    icon: '🕳️',
    color: '#9333ea',
    energyCost: 44,
    cooldown: 11.5,
    description: 'Unleashes a massive dark-energy detonation with devastating AoE damage.'
  },
  {
    id: 'meteor_impact',
    name: 'Meteor Impact',
    category: 'Energy',
    rarity: 'mythic',
    icon: '☄️',
    color: '#f43f5e',
    energyCost: 50,
    cooldown: 13.0,
    description: 'Summons a blazing supernatural meteor onto nearby enemies for catastrophic impact.'
  },

  // Movement & Defensive Abilities (5)
  {
    id: 'teleport_dash',
    name: 'Teleport Dash',
    category: 'Movement & Defense',
    rarity: 'common',
    icon: '🌀',
    color: '#a855f7',
    energyCost: 18,
    cooldown: 4.0,
    description: 'Instantly blinks forward through space with invulnerability frames and a spectral trail.'
  },
  {
    id: 'shadow_step',
    name: 'Shadow Step',
    category: 'Movement & Defense',
    rarity: 'rare',
    icon: '👤',
    color: '#6366f1',
    energyCost: 22,
    cooldown: 5.5,
    description: 'Teleports directly behind the nearest targeted ghost for an immediate ambush strike.'
  },
  {
    id: 'energy_shield',
    name: 'Energy Shield',
    category: 'Movement & Defense',
    rarity: 'common',
    icon: '🛡️',
    color: '#22d3ee',
    energyCost: 28,
    cooldown: 11.0,
    description: 'Creates a visible spirit barrier for 8s that reduces incoming ghost damage by 70%.'
  },
  {
    id: 'time_freeze',
    name: 'Time Freeze',
    category: 'Movement & Defense',
    rarity: 'epic',
    icon: '⏳',
    color: '#a5f3fc',
    energyCost: 42,
    cooldown: 14.0,
    description: 'Freezes nearby enemies in time for 3.5s, leaving them defenseless.'
  },
  {
    id: 'spirit_healing',
    name: 'Spirit Healing',
    category: 'Movement & Defense',
    rarity: 'rare',
    icon: '💚',
    color: '#4ade80',
    energyCost: 35,
    cooldown: 15.0,
    description: 'Channels restorative forest spirit energy to heal 35 HP.'
  },

  // Superhuman Abilities (5)
  {
    id: 'super_strength',
    name: 'Super Strength',
    category: 'Superhuman',
    rarity: 'common',
    icon: '💪',
    color: '#ef4444',
    energyCost: 28,
    cooldown: 10.5,
    description: 'Boosts physical attack damage by 75% and empowers heavy knockback for 10s.'
  },
  {
    id: 'blood_rage',
    name: 'Blood Rage',
    category: 'Superhuman',
    rarity: 'rare',
    icon: '🩸',
    color: '#dc2626',
    energyCost: 34,
    cooldown: 12.0,
    description: 'Enters a crimson battle frenzy for 9s, increasing all combat damage by 90%.'
  },
  {
    id: 'lightning_speed',
    name: 'Lightning Speed',
    category: 'Superhuman',
    rarity: 'epic',
    icon: '💨',
    color: '#fde047',
    energyCost: 30,
    cooldown: 11.0,
    description: 'Surges reflexes for 9s: +40% movement speed and faster energy regeneration.'
  },
  {
    id: 'gravity_crush',
    name: 'Gravity Crush',
    category: 'Superhuman',
    rarity: 'epic',
    icon: '🌌',
    color: '#8b5cf6',
    energyCost: 44,
    cooldown: 12.5,
    description: 'Pulls nearby ghosts inward into a crushing singularity and deals heavy damage.'
  },
  {
    id: 'blood_moon_ultimate',
    name: 'Blood Moon Ultimate',
    category: 'Superhuman',
    rarity: 'mythic',
    icon: '🌑',
    color: '#ff1e2d',
    energyCost: 60,
    cooldown: 16.0,
    description: 'Awakens your strongest Blood Moon form for 10s: massive damage, speed, shockwave, and crimson meteors.'
  }
];

export const POWER_MAP: Record<PowerId, PowerDef> = POWERS.reduce(
  (acc, p) => {
    acc[p.id] = p;
    return acc;
  },
  {} as Record<PowerId, PowerDef>
);

export const LEGENDARY_FISTS: FistDef[] = [
  {
    id: 'titan_fist',
    name: 'TITAN FIST',
    icon: '🪨',
    color: '#94a3b8',
    damageBonus: 0.25,
    knockbackBonus: 1.45,
    effectDesc: '+25% Punch Damage, +45% Knockback, Heavy Kinetic Impact',
    unlockConditionDesc: 'Complete any level with 100/100 HP, 0 damage received, all ghosts defeated, and S+ grade.'
  },
  {
    id: 'inferno_fist',
    name: 'INFERNO FIST',
    icon: '🔥',
    color: '#f97316',
    damageBonus: 0.32,
    knockbackBonus: 1.15,
    effectDesc: '+32% Punch Damage, Flame Bursts & Burning Damage on Ghosts',
    unlockConditionDesc: 'Achieve 8+ Best Combo, 70%+ Accuracy, defeat all ghosts, and earn SS+ grade.'
  },
  {
    id: 'thunder_fist',
    name: 'THUNDER FIST',
    icon: '⚡',
    color: '#38bdf8',
    damageBonus: 0.28,
    knockbackBonus: 1.2,
    effectDesc: '+28% Punch Damage, Lightning Impact & Short Stun on Heavy Punches',
    unlockConditionDesc: 'Successfully dodge 4+ ghost attacks, defeat all ghosts, and earn SS+ grade.'
  },
  {
    id: 'shadow_fist',
    name: 'SHADOW FIST',
    icon: '🌑',
    color: '#a855f7',
    damageBonus: 0.35,
    knockbackBonus: 1.25,
    effectDesc: '+35% Punch Damage, Dark Smoke Trail & Shadow Energy Impact',
    unlockConditionDesc: 'Complete Level 4+ with <=20 damage taken, 4+ blocks/dodges, and earn SS+ grade.'
  },
  {
    id: 'blood_moon_fist',
    name: 'BLOOD MOON FIST',
    icon: '🩸',
    color: '#ff1e2d',
    damageBonus: 0.55,
    knockbackBonus: 1.5,
    effectDesc: '+55% Punch Damage, Glowing Crimson Cracks & Shockwave Finisher',
    unlockConditionDesc: 'Complete Level 6+ with 100/100 HP, 0 damage taken, all ghosts defeated, and SSS grade.'
  }
];

export const FIST_MAP: Record<FistId, FistDef> = LEGENDARY_FISTS.reduce(
  (acc, f) => {
    acc[f.id] = f;
    return acc;
  },
  {} as Record<FistId, FistDef>
);
