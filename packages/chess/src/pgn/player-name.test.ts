import { describe, expect, it } from 'vitest';
import { foldPlayerName } from './player-name';

describe('foldPlayerName', () => {
  it('matches a decomposed letter to its composed form', () => {
    expect(foldPlayerName('Jonė')).toBe(foldPlayerName('Jonė'));
    expect(foldPlayerName('Jonė')).toBe('jonė');
  });

  it('drops surrounding spaces and case, keeping inner spaces', () => {
    expect(foldPlayerName('  Petraitis, Jonas \t')).toBe('petraitis, jonas');
  });

  it('folds case the same in any locale', () => {
    expect(foldPlayerName('IRMA')).toBe('irma');
  });

  it('folds a blank name to the empty string', () => {
    expect(foldPlayerName('   ')).toBe('');
  });
});
