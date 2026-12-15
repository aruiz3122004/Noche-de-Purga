/**
 * Pure cooperative difficulty scaling for 1 to 4 online players.
 * Keeps solo (1P) untouched while ramping up enemy count, toughness,
 * respawn tempo, and super-boss pressure for 2-4 player squads.
 */
export interface CoopBalanceProfile {
  playerCount: number;
  killerCountMult: number;
  killerHpMult: number;
  killerSpeedBonus: number;
  respawnCooldownMult: number;
  bossCountdownMult: number;
  escapePartsBonus: number;
  label: string;
}

export function getCoopBalance(playerCount: number): CoopBalanceProfile {
  const count = Math.max(1, Math.min(4, Math.round(playerCount)));
  switch (count) {
    case 1:
      return {
        playerCount: 1,
        killerCountMult: 1.0,
        killerHpMult: 1.0,
        killerSpeedBonus: 1.0,
        respawnCooldownMult: 1.0,
        bossCountdownMult: 1.0,
        escapePartsBonus: 0,
        label: 'Solo (1P)',
      };
    case 2:
      return {
        playerCount: 2,
        killerCountMult: 1.25,
        killerHpMult: 1.2,
        killerSpeedBonus: 1.04,
        respawnCooldownMult: 0.85,
        bossCountdownMult: 0.88,
        escapePartsBonus: 0,
        label: 'Dúo (2P · +25% amenaza)',
      };
    case 3:
      return {
        playerCount: 3,
        killerCountMult: 1.5,
        killerHpMult: 1.38,
        killerSpeedBonus: 1.08,
        respawnCooldownMult: 0.72,
        bossCountdownMult: 0.78,
        escapePartsBonus: 0,
        label: 'Escuadrón (3P · +50% amenaza)',
      };
    default:
      return {
        playerCount: 4,
        killerCountMult: 1.75,
        killerHpMult: 1.55,
        killerSpeedBonus: 1.12,
        respawnCooldownMult: 0.62,
        bossCountdownMult: 0.68,
        escapePartsBonus: 0,
        label: 'Purga 4P (+75% amenaza)',
      };
  }
}
