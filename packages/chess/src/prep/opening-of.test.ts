// The opening of a found game (R-326): by exact name and code, else by its
// ECO code's family, by exact name alone with no code (#529), else none; and
// the entries' ids for an address.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ECO } from '../openings/data/eco';
import {
  ECO_ENTRY_COUNT,
  ecoEntryById,
  ecoEntryId,
  openingOfGame,
} from './opening-of';

describe('openingOfGame', () => {
  it('finds the entry with the exact name and code', () => {
    const entry = openingOfGame('B90', 'Sicilian Defense: Najdorf Variation');
    expect(entry?.moves).toEqual([
      'e4',
      'c5',
      'Nf3',
      'd6',
      'd4',
      'cxd4',
      'Nxd4',
      'Nf6',
      'Nc3',
      'a6',
    ]);
  });
  it('takes the first in table order when a name and code are shared', () => {
    expect(openingOfGame('B10', 'Caro-Kann Defense')?.moves).toEqual([
      'e4',
      'c6',
    ]);
  });
  it('falls back to the family entry of the ECO code for an unknown name', () => {
    const entry = openingOfGame('B20', 'Sicilian Defense: No Such Line');
    expect(entry?.name).toBe('Sicilian Defense');
    expect(entry?.moves).toEqual(['e4', 'c5']);
  });
  it('does not take a name from another code', () => {
    expect(openingOfGame('C00', 'Sicilian Defense')?.name).toBe(
      'French Defense',
    );
  });
  it('falls back to the family entry when the game has no name', () => {
    expect(openingOfGame('C60', null)?.name).toBe('Ruy Lopez');
  });
  it('matches the exact name alone for a game with no code (#529)', () => {
    expect(openingOfGame(null, 'Sicilian Defense')?.moves).toEqual([
      'e4',
      'c5',
    ]);
    expect(openingOfGame(null, 'Caro-Kann Defense')?.moves).toEqual([
      'e4',
      'c6',
    ]);
  });
  it('gives none for an unknown code, an unknown name with no code, or nothing', () => {
    expect(openingOfGame('Z99', 'Sicilian Defense')).toBeNull();
    expect(openingOfGame('Z99', null)).toBeNull();
    expect(openingOfGame(null, 'Nowhere Opening')).toBeNull();
    expect(openingOfGame(null, null)).toBeNull();
  });
});

describe('ecoEntryId and ecoEntryById', () => {
  it('round-trips every entry of the table', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: ECO_ENTRY_COUNT - 1 }), (id) => {
        const entry = ecoEntryById(id);
        expect(entry).toBe(ECO[id]);
        expect(entry === null ? null : ecoEntryId(entry)).toBe(id);
      }),
    );
  });
  it('gives none for an id out of range or not whole', () => {
    expect(ECO_ENTRY_COUNT).toBe(ECO.length);
    expect(ecoEntryById(-1)).toBeNull();
    expect(ecoEntryById(ECO_ENTRY_COUNT)).toBeNull();
    expect(ecoEntryById(1.5)).toBeNull();
    expect(ecoEntryById(0)).toBe(ECO[0]);
  });
  it('throws for an entry not taken from the table', () => {
    const copy = { code: 'A00', name: 'Amar Opening', moves: ['Nh3'], key: '' };
    expect(() => ecoEntryId(copy)).toThrow('not a taxonomy entry');
  });
});
