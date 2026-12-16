import { describe, expect, it } from 'vitest';
import { ROUTES } from './paths';

describe('ROUTES', () => {
  it('names the repertoire list and the import page in English', () => {
    expect(ROUTES.repertoires).toBe('/repertoires');
    expect(ROUTES.repertoireImport).toBe('/repertoires/import');
  });

  it('names the coach dashboard and the "My coaches" screen of settings', () => {
    expect(ROUTES.coach).toBe('/coach');
    expect(ROUTES.myCoaches).toBe('/settings/coaches');
  });

  it('names the training screen of settings (R-205, #485)', () => {
    expect(ROUTES.trainingSettings).toBe('/settings/training');
  });
});
