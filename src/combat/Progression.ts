import { POWERS } from '../data/powers';
import { WEAPONS } from '../data/weapons';
import {
  CombatTelemetry,
  FistId,
  PerformanceGrade,
  PerformanceResult,
  PowerId,
  SaveData,
  WeaponId
} from '../types/game';

/**
 * Authoritative progression helpers — single source of truth for:
 * - Weapon unlocks
 * - Play With Friends access
 * - Level completion & save migration
 */
export function getUnlockedWeaponsForCompleted(completedLevels: number[]): WeaponId[] {
  const completedSet = new Set(completedLevels);
  return WEAPONS.filter((w) => w.unlockLevel === 1 || completedSet.has(w.unlockLevel)).map((w) => w.id);
}

export function isPlayWithFriendsUnlocked(save: Pick<SaveData, 'completedLevels'>): boolean {
  return Array.isArray(save.completedLevels) && save.completedLevels.includes(5);
}

export function reconcileProgression(save: SaveData): SaveData {
  // Sanitize completedLevels to unique valid integers 1..10
  const validCompleted = Array.from(
    new Set(
      (Array.isArray(save.completedLevels) ? save.completedLevels : [])
        .map((n) => Math.floor(Number(n)))
        .filter((n) => n >= 1 && n <= 10)
    )
  ).sort((a, b) => a - b);

  // Legacy save migration: only if completedLevels is missing/empty while highestUnlockedLevel > 1
  if (validCompleted.length === 0 && save.highestUnlockedLevel > 1) {
    const inferredMax = Math.min(9, save.highestUnlockedLevel - 1);
    for (let lvl = 1; lvl <= inferredMax; lvl++) {
      validCompleted.push(lvl);
    }
  }

  save.completedLevels = validCompleted;
  const maxCompleted = validCompleted.length > 0 ? Math.max(...validCompleted) : 0;
  save.highestUnlockedLevel = Math.max(1, Math.min(10, Math.max(save.highestUnlockedLevel || 1, Math.min(10, maxCompleted + 1))));

  // Strictly recalculate unlockedWeapons from verified completedLevels (removes invalid old unlocks)
  const unlockedWeapons = getUnlockedWeaponsForCompleted(validCompleted);
  save.unlockedWeapons = unlockedWeapons;

  // Sanitize quick-slot equippedWeapons (max 3) & activeWeapon
  const validEquipped = (Array.isArray(save.equippedWeapons) ? save.equippedWeapons : [])
    .filter((id) => unlockedWeapons.includes(id))
    .slice(0, 3);
  if (validEquipped.length === 0) {
    validEquipped.push('katana');
  }
  save.equippedWeapons = validEquipped;
  save.activeWeapon = unlockedWeapons.includes(save.activeWeapon) ? save.activeWeapon : validEquipped[0];

  return save;
}

export interface LevelRewardResult {
  performance: PerformanceResult;
  guaranteedPower: PowerId | null;
  bonusPower: PowerId | null;
  unlockedFist: FistId | null;
  shardsEarned: number;
}

export function evaluatePerformance(t: CombatTelemetry): PerformanceResult {
  const totalAttacks = t.attacksLanded + t.attacksMissed;
  const accuracy = totalAttacks > 0 ? Math.round((t.attacksLanded / totalAttacks) * 100) : 100;

  // Remaining health (0..32)
  const hpScore = (t.remainingHp / Math.max(1, t.maxHp)) * 32;
  // Damage avoidance (0..20)
  const dmgScore = Math.max(0, 20 - t.damageReceived * 0.28);
  // Accuracy (0..18)
  const accScore = (accuracy / 100) * 18;
  // Combo & Defense skill (0..18)
  const comboScore = Math.min(10, t.bestCombo * 1.1);
  const defenseScore = Math.min(8, (t.successfulDodges + t.successfulBlocks) * 1.6);
  // Speed & Power usage (0..12)
  const targetTime = 45 + t.level * 18;
  const timeScore = Math.max(0, Math.min(8, 8 * (targetTime / Math.max(20, t.timeTakenSec))));
  const powerScore = Math.min(4, t.powersUsed * 1.2);

  const rawScore = Math.round(hpScore + dmgScore + accScore + comboScore + defenseScore + timeScore + powerScore);
  const score = Math.max(0, Math.min(100, rawScore));

  let grade: PerformanceGrade = 'C';
  let bonusChance = 0;

  if (score >= 95) {
    grade = 'SSS';
    bonusChance = 0.9;
  } else if (score >= 85) {
    grade = 'SS';
    bonusChance = 0.65;
  } else if (score >= 75) {
    grade = 'S';
    bonusChance = 0.35;
  } else if (score >= 60) {
    grade = 'A';
  } else if (score >= 40) {
    grade = 'B';
  }

  return { score, grade, accuracy, bonusChance };
}

function pickRandomUnownedPower(unlocked: PowerId[], allowHighRarity: boolean): PowerId | null {
  const pool = POWERS.filter((p) => {
    if (unlocked.includes(p.id)) return false;
    if (!allowHighRarity && p.rarity === 'mythic') return false;
    return true;
  });
  const finalPool = pool.length > 0 ? pool : POWERS.filter((p) => !unlocked.includes(p.id));
  if (finalPool.length === 0) return null;
  return finalPool[Math.floor(Math.random() * finalPool.length)].id;
}

function gradeAtLeast(grade: PerformanceGrade, min: PerformanceGrade): boolean {
  const order: PerformanceGrade[] = ['C', 'B', 'A', 'S', 'SS', 'SSS'];
  return order.indexOf(grade) >= order.indexOf(min);
}

export function evaluateAndGrantRewards(
  save: SaveData,
  telemetry: CombatTelemetry,
  expectedGhosts: number
): LevelRewardResult {
  const performance = evaluatePerformance(telemetry);
  const allGhostsDefeated = telemetry.ghostsDefeated >= expectedGhosts;
  const fullHp = telemetry.remainingHp >= telemetry.maxHp && telemetry.damageReceived === 0;

  // 1. Guaranteed 1 new unowned power per completed level
  let guaranteedPower: PowerId | null = pickRandomUnownedPower(
    save.unlockedPowers,
    telemetry.level >= 5 || gradeAtLeast(performance.grade, 'S')
  );
  if (guaranteedPower) {
    save.unlockedPowers.push(guaranteedPower);
  }

  // 2. Performance-based bonus power unlock
  let bonusPower: PowerId | null = null;
  if (performance.bonusChance > 0 && Math.random() < performance.bonusChance) {
    bonusPower = pickRandomUnownedPower(save.unlockedPowers, true);
    if (bonusPower) {
      save.unlockedPowers.push(bonusPower);
    }
  }

  // 3. Spirit shards if all 20 powers already unlocked (or as extra reward)
  let shardsEarned = 0;
  if (!guaranteedPower) {
    shardsEarned += 50;
  }
  if (performance.bonusChance > 0 && !bonusPower && save.unlockedPowers.length >= POWERS.length) {
    shardsEarned += 35;
  }
  save.spiritShards += shardsEarned;

  // 4. Extremely Rare Legendary Fist Achievement Evaluation (deterministic, never random)
  let unlockedFist: FistId | null = null;
  const tryUnlockFist = (id: FistId, cond: boolean) => {
    if (!unlockedFist && cond && !save.unlockedFists.includes(id)) {
      save.unlockedFists.push(id);
      unlockedFist = id;
    }
  };

  // Blood Moon Fist (rarest) checked first
  tryUnlockFist(
    'blood_moon_fist',
    telemetry.level >= 6 && fullHp && allGhostsDefeated && performance.grade === 'SSS'
  );
  // Titan Fist
  tryUnlockFist(
    'titan_fist',
    fullHp && allGhostsDefeated && gradeAtLeast(performance.grade, 'S')
  );
  // Inferno Fist
  tryUnlockFist(
    'inferno_fist',
    telemetry.bestCombo >= 8 && performance.accuracy >= 70 && allGhostsDefeated && gradeAtLeast(performance.grade, 'SS')
  );
  // Thunder Fist
  tryUnlockFist(
    'thunder_fist',
    telemetry.successfulDodges >= 4 && allGhostsDefeated && gradeAtLeast(performance.grade, 'SS')
  );
  // Shadow Fist
  tryUnlockFist(
    'shadow_fist',
    telemetry.level >= 4 &&
      telemetry.damageReceived <= 20 &&
      telemetry.successfulDodges + telemetry.successfulBlocks >= 4 &&
      gradeAtLeast(performance.grade, 'SS')
  );

  if (performance.score > save.bestScore) {
    save.bestScore = performance.score;
  }
  if (!save.completedLevels.includes(telemetry.level)) {
    save.completedLevels.push(telemetry.level);
  }
  if (telemetry.level >= save.highestUnlockedLevel && telemetry.level < 10) {
    save.highestUnlockedLevel = telemetry.level + 1;
  }
  reconcileProgression(save);

  return {
    performance,
    guaranteedPower,
    bonusPower,
    unlockedFist,
    shardsEarned
  };
}
