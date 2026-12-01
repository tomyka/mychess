import {
  VARIATION_REFUSALS,
  type VariationRefusal,
  type InProgressRefusal,
} from '@mychess/chess';
import { useTranslations } from 'next-intl';

/**
 * A variation's title by id, as the page titles it; null for a variation the
 * page does not hold (a stale answer), so no id ever reaches the words.
 */
export type TitleOf = (variationId: string) => string | null;

/** A refusal's words: always some for a variation in progress. */
export interface RefusalText {
  (refusal: InProgressRefusal): string;
  (refusal: VariationRefusal): string | null;
}

/**
 * Why a variation may not be learned now, in words: the one place a
 * refusal's reason becomes text (R-269, R-270). The variation in progress to
 * finish first, by its title, or without one when `titleOf` has none; that
 * the day's variations are used; null for a variation with nothing new, which
 * says nothing. Learn variation, the variation rows and the training screen's
 * empty state all say it through this.
 */
export function useVariationRefusalText(titleOf: TitleOf): RefusalText {
  const t = useTranslations();
  function text(refusal: InProgressRefusal): string;
  function text(refusal: VariationRefusal): string | null;
  function text(refusal: VariationRefusal): string | null {
    switch (refusal.reason) {
      case VARIATION_REFUSALS.inProgress: {
        const title = titleOf(refusal.variationId);
        return title === null
          ? t(refusal.reason)
          : t('training.variation.finishFirst', { title });
      }
      case VARIATION_REFUSALS.noneLeftToday:
        return t(refusal.reason);
      case VARIATION_REFUSALS.nothingNew:
        return null;
    }
  }
  return text;
}
