/**
 * ALL game tuning values live here. Balancing the game should only ever mean
 * editing this file. Nothing else in the codebase should contain magic numbers
 * that change how the game feels.
 *
 * The `GameConfig` interface is the contract: the page frontmatter can override
 * some of these at build time (container -> island props), and the pure game
 * functions in `src/lib/game.ts` take a GameConfig as an argument so tests can
 * pass in their own tiny configs.
 */

/** Every tunable number in the game. All fields are required. */
export interface GameConfig {
  // --- time ---------------------------------------------------------------
  /** Real milliseconds per in-game day. */
  dayLengthMs: number;
  /** The monsoon arrives on this day. Raft not finished by then = lose. */
  daysToEscape: number;

  // --- starting state -----------------------------------------------------
  startingFood: number;
  startingWood: number;
  /** One survivor is created per name. */
  survivorNames: readonly string[];
  maxHealth: number;
  /** Survivors at or below this health are too weak to work (but still eat). */
  weakHealth: number;

  // --- goal ---------------------------------------------------------------
  /** Raft points needed to win. */
  raftGoal: number;

  // --- daily upkeep and jobs (per survivor, per day) -----------------------
  foodPerSurvivor: number;
  woodcutterWood: number;
  foragerFood: number;
  /** A builder converts up to this much wood into the same amount of raft. */
  builderRate: number;

  // --- manual clicks (one per island) -------------------------------------
  /** How many times each island's action button can be used per day. */
  clicksPerDay: number;
  chopWood: number;
  gatherFood: number;
  /** Wood spent (and raft gained) per Hammer click. */
  hammerWood: number;

  // --- random events ------------------------------------------------------
  /** Chance (0-1) that an event happens on a given day. */
  eventChance: number;
  /** No events during the first N days, so the player can settle in. */
  eventGraceDays: number;
  stormDamage: number;
  crateFood: number;
  crateWood: number;
  feverDays: number;
  /** Fraction (0-1) of the wood pile that termites eat. */
  termiteLoss: number;
  /** Builder output multiplier on a calm-seas day. */
  calmSeasMultiplier: number;
  /** Name given to the castaway who may join mid-game (at most once). */
  castawayName: string;
}

/**
 * Default tuning, chosen with the balance bots in src/lib/balance.test.ts:
 * a perfect bot wins ~93% (avg. day ~32 x 6 s = about 3:10), a bot that clicks half
 * as often wins ~43%, and bots that skip food or skip clicking almost never
 * win. See docs/DESIGN.md for the reasoning.
 * `as const satisfies` keeps the literal values while still checking the shape.
 */
export const DEFAULT_CONFIG = {
  dayLengthMs: 6000,
  daysToEscape: 40,

  startingFood: 16,
  startingWood: 0,
  survivorNames: ['Marina', 'Finn', 'Coral', 'Jonah'],
  maxHealth: 3,
  weakHealth: 1,

  raftGoal: 140,

  foodPerSurvivor: 2,
  woodcutterWood: 3,
  foragerFood: 5,
  builderRate: 2,

  clicksPerDay: 2,
  chopWood: 1,
  gatherFood: 1,
  hammerWood: 1,

  eventChance: 0.3,
  eventGraceDays: 3,
  stormDamage: 15,
  crateFood: 10,
  crateWood: 4,
  feverDays: 3,
  termiteLoss: 0.3,
  calmSeasMultiplier: 2,
  castawayName: 'Pip',
} as const satisfies GameConfig;
