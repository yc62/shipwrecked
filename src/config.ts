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
  /** The monsoon arrives at the end of this day. Raft not finished by then = lose. */
  daysToEscape: number;

  // --- starting state -----------------------------------------------------
  startingFood: number;
  startingWood: number;
  /** One survivor is created per name. */
  survivorNames: readonly string[];

  // --- goal ---------------------------------------------------------------
  /** Raft planks needed to win. */
  raftGoal: number;

  // --- daily upkeep and jobs (per survivor, per day) -----------------------
  /** Food each survivor eats every evening. Short on food = someone leaves. */
  foodPerSurvivor: number;
  woodcutterWood: number;
  foragerFood: number;
  /** A builder turns up to this much wood into the same number of planks. */
  builderRate: number;

  // --- island buttons -----------------------------------------------------
  /** After a click, a button refills for this long before it works again. */
  clickCooldownMs: number;
  chopWood: number;
  gatherFood: number;
  /** Wood spent (and planks gained) per Hammer click. */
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
}

/**
 * Default tuning, chosen with the balance bots in src/lib/balance.test.ts
 * (300 seeded runs each): an attentive bot (12 clicks a day) wins ~90%, on
 * day ~15 (about 2:35); a sloppy bot (5 clicks a day) wins ~20%; bots that
 * never click or never feed the camp lose every run. Jobs do most of the
 * work, and clicks are the boost that decides close runs.
 * See docs/DESIGN.md for the reasoning.
 * `as const satisfies` keeps the literal values while still checking the shape.
 */
export const DEFAULT_CONFIG = {
  dayLengthMs: 10000,
  daysToEscape: 20,

  startingFood: 8,
  startingWood: 0,
  survivorNames: ['Marina', 'Finn', 'Coral', 'Jonah'],

  raftGoal: 140,

  foodPerSurvivor: 1,
  woodcutterWood: 5,
  foragerFood: 3,
  builderRate: 3,

  clickCooldownMs: 800,
  chopWood: 1,
  gatherFood: 1,
  hammerWood: 1,

  eventChance: 0.3,
  eventGraceDays: 2,
  stormDamage: 20,
  crateFood: 6,
  crateWood: 4,
  feverDays: 2,
} as const satisfies GameConfig;
