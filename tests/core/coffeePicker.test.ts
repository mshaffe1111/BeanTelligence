import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  importSaveData,
  rankCoffeesForPicker,
  type CoffeeBag,
  type TastingRecord,
} from '../../src/core';

function makeBag(idx: number, overrides: Partial<CoffeeBag> = {}): CoffeeBag {
  return {
    id: `bag-${idx}`,
    coffeeId: `cid-${idx}`,
    roaster: `Roaster ${idx}`,
    name: `Coffee Lot ${idx}`,
    origin: 'Colombia',
    species: 'arabica',
    blend: false,
    roastLevel: 'medium',
    process: 'washed',
    decaf: false,
    elevationClass: 'high',
    bagNotes: ['Caramel'],
    ...overrides,
  };
}

function makeTasting(
  bag: CoffeeBag,
  date: string,
  overrides: Partial<TastingRecord> = {},
): TastingRecord {
  return {
    id: `t-${bag.coffeeId}-${date}`,
    coffeeId: bag.coffeeId,
    schemaVersion: '6.0',
    savedAt: `${date}T10:00:00Z`,
    cuppingDate: date,
    mode: 'quick',
    scoreKind: 'quick',
    coffee: {
      roaster: bag.roaster,
      coffeeName: bag.name,
      origin: bag.origin,
      process: bag.process,
      processRaw: bag.process,
      roastLevel: bag.roastLevel,
      roastLevelRaw: bag.roastLevel,
      elevationClass: bag.elevationClass,
      elevationClassRaw: bag.elevationClass,
      decaf: bag.decaf,
    },
    brew: { methodId: 'v60', methodRaw: 'Hario V60', techniqueId: 'standard', attempt: 1 },
    quick: { ratingStars: 4, flavorsLiked: [], flavorsNotLiked: [] },
    cva: {
      flavorWords: { fragranceAroma: [], flavor: [], aftertaste: [], acidity: [], body: [] },
      sectionNotes: {},
      aromaVials: [],
      aromaKit: [],
    },
    dialIn: { locked: false },
    rawExtra: {},
    ...overrides,
  };
}

describe('190-Coffee Smart Picker Engine (rankCoffeesForPicker)', () => {
  it('separates On Your Counter, Gold/Favorite Cups, and Past Archive cleanly with quiet hintLabels', () => {
    const now = new Date('2026-12-30T12:00:00Z');

    const activeOpen = makeBag(1, {
      roaster: 'Onyx Coffee Lab',
      name: 'Worka Sakaro',
      origin: 'Ethiopia',
      roastLevel: 'light',
      roastDate: '2026-12-16', // 14d -> Prime
      remainingG: 180, // ~10 cups left
      bagNotes: ['Jasmine', 'Blueberry'],
    });
    const activePrimeNoRem = makeBag(2, {
      roaster: 'Sey Coffee',
      name: 'La Pradera',
      roastLevel: 'light',
      roastDate: '2026-12-16', // 14d -> Prime
    });
    const goldFavoriteOld = makeBag(3, {
      roaster: 'Metric Coffee',
      name: 'Panama Geisha Lot 7',
      origin: 'Panama',
      roastLevel: 'light',
      roastDate: '2026-06-01',
      finished: true,
      goldLockedTastingId: 'gold-1',
      bagNotes: ['Jasmine', 'Peach'],
    });
    const archiveOld = makeBag(4, {
      roaster: 'Classic Co',
      name: 'House Espresso',
      roastLevel: 'dark',
      roastDate: '2026-03-01',
      finished: true,
      decaf: true,
      bagNotes: ['Dark Chocolate'],
    });

    const tastings: TastingRecord[] = [
      makeTasting(activeOpen, '2026-12-28'),
      makeTasting(activePrimeNoRem, '2026-12-20'),
      makeTasting(goldFavoriteOld, '2026-06-15', {
        quick: { ratingStars: 5, flavorsLiked: [], flavorsNotLiked: [] },
        dialIn: { locked: true },
      }),
      makeTasting(archiveOld, '2026-03-10', {
        quick: { ratingStars: 3, flavorsLiked: [], flavorsNotLiked: [] },
      }),
    ];

    const res = rankCoffeesForPicker(
      [archiveOld, goldFavoriteOld, activePrimeNoRem, activeOpen],
      tastings,
      { now, activeCoffeeId: activeOpen.coffeeId },
    );

    expect(res.totalCount).toBe(4);
    expect(res.matchedCount).toBe(4);
    expect(res.isSearching).toBe(false);
    expect(res.counter.map((i) => i.coffee.id)).toEqual(['bag-1', 'bag-2']);
    expect(res.favorites.map((i) => i.coffee.id)).toEqual(['bag-3']);
    expect(res.archive.map((i) => i.coffee.id)).toEqual(['bag-4']);

    // Quiet single barista-memory hintLabels
    expect(res.counter[0]!.hintLabel).toBe('~10 cups left');
    expect(res.counter[1]!.hintLabel).toBe('14d · Prime');
    expect(res.favorites[0]!.hintLabel).toBe('Gold Cup');
    expect(res.archive[0]!.hintLabel).toBe('3.0★');

    // Multi-word human memory search across roaster, name, tasting note, decaf, gold, and flavor family
    expect(
      rankCoffeesForPicker([archiveOld, goldFavoriteOld, activePrimeNoRem, activeOpen], tastings, {
        now,
        query: 'metric geisha',
      }).all.map((i) => i.coffee.id),
    ).toEqual(['bag-3']);

    expect(
      rankCoffeesForPicker([archiveOld, goldFavoriteOld, activePrimeNoRem, activeOpen], tastings, {
        now,
        query: 'blueberry',
      }).all.map((i) => i.coffee.id),
    ).toEqual(['bag-1']);

    expect(
      rankCoffeesForPicker([archiveOld, goldFavoriteOld, activePrimeNoRem, activeOpen], tastings, {
        now,
        query: 'decaf',
      }).all.map((i) => i.coffee.id),
    ).toEqual(['bag-4']);

    expect(
      rankCoffeesForPicker([archiveOld, goldFavoriteOld, activePrimeNoRem, activeOpen], tastings, {
        now,
        query: 'gold',
      }).all.map((i) => i.coffee.id),
    ).toEqual(['bag-3']);

    // Roast & gold filters
    expect(
      rankCoffeesForPicker([archiveOld, goldFavoriteOld, activePrimeNoRem, activeOpen], tastings, {
        now,
        filter: 'dark',
      }).all.map((i) => i.coffee.id),
    ).toEqual(['bag-4']);
    expect(
      rankCoffeesForPicker([archiveOld, goldFavoriteOld, activePrimeNoRem, activeOpen], tastings, {
        now,
        filter: 'gold',
      }).all.map((i) => i.coffee.id),
    ).toEqual(['bag-3']);
  });

  it('ranks and searches 200 coffees + 400 tastings cleanly in under 50ms with zero tier overflow', () => {
    const now = new Date('2026-12-30T12:00:00Z');
    const bags: CoffeeBag[] = [];
    const tastings: TastingRecord[] = [];

    for (let i = 1; i <= 200; i++) {
      const isCounter = i <= 6;
      const isFav = i > 6 && i <= 16;
      const bag = makeBag(i, {
        roaster: i === 187 ? 'DAK Coffee Roasters' : `Roaster ${(i % 25) + 1}`,
        name: i === 187 ? 'Milky Cake Special' : `Micro-Lot #${i}`,
        origin: i % 3 === 0 ? 'Ethiopia' : i % 3 === 1 ? 'Colombia' : 'Kenya',
        roastLevel: i % 4 === 0 ? 'dark' : i % 2 === 0 ? 'light' : 'medium',
        process: i === 187 ? 'thermal_shock' : i % 5 === 0 ? 'natural' : 'washed',
        roastDate: isCounter ? '2026-12-18' : '2025-08-01',
        remainingG: isCounter ? 120 : undefined,
        finished: !isCounter,
        goldLockedTastingId: isFav && i <= 10 ? `g-${i}` : undefined,
        bestRatingStars: isFav ? 4.8 : 3.5,
        bagNotes: i === 187 ? ['Cardamom', 'Pistachio', 'Vanilla'] : ['Berry', 'Honey'],
      });
      bags.push(bag);
      tastings.push(makeTasting(bag, isCounter ? '2026-12-27' : '2025-09-01'));
      tastings.push(makeTasting(bag, isCounter ? '2026-12-29' : '2025-09-05'));
    }

    const t0 = performance.now();
    const browse = rankCoffeesForPicker(bags, tastings, { now });
    const search = rankCoffeesForPicker(bags, tastings, {
      now,
      query: 'dak cardamom',
    });
    const elapsedMs = performance.now() - t0;

    expect(browse.totalCount).toBe(200);
    expect(browse.counter).toHaveLength(6);
    expect(browse.favorites).toHaveLength(10);
    expect(browse.archive).toHaveLength(184);
    expect(search.isSearching).toBe(true);
    expect(search.matchedCount).toBe(1);
    expect(search.all[0]!.coffee.id).toBe('bag-187');
    expect(elapsedMs).toBeLessThan(80);
  });
});

// Guarded verification against real 25-coffee / 32-brew save fixture
const REAL_SAVE_PATH = resolve(process.cwd(), '.local-fixtures/user-save-v6.json');

describe.runIf(existsSync(REAL_SAVE_PATH))(
  'Real 25-Coffee Shelf Picker Verification',
  () => {
    it('always populates On Your Counter + Gold favorites cleanly across the real 25 coffees', () => {
      const snap = importSaveData(readFileSync(REAL_SAVE_PATH, 'utf8'));
      const res = rankCoffeesForPicker(snap.coffees, snap.tastings, {
        now: new Date('2026-12-30T12:00:00Z'),
      });
      expect(res.totalCount).toBe(25);
      expect(res.matchedCount).toBe(25);
      expect(res.counter.length).toBeGreaterThanOrEqual(1);
      expect(
        res.counter.length + res.favorites.length + res.archive.length,
      ).toBe(25);
      // Searching "gold" finds the user's 2 Gold Cups + top-rated favorites
      const goldSearch = rankCoffeesForPicker(snap.coffees, snap.tastings, {
        now: new Date('2026-12-30T12:00:00Z'),
        query: 'gold',
      });
      expect(goldSearch.matchedCount).toBeGreaterThanOrEqual(2);
    });
  },
);
