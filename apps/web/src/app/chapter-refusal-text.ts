import { CHAPTER_REFUSALS, type ChapterRefusal } from '@mychess/chess';
import { useTranslations } from 'next-intl';

/**
 * A chapter's title by id, as the page titles it; null for a chapter the
 * page does not hold (a stale answer), so no id ever reaches the words.
 */
export type TitleOf = (chapterId: string) => string | null;

/** The refusal that names the chapter in progress to finish first. */
type InProgress = Extract<
  ChapterRefusal,
  { readonly reason: typeof CHAPTER_REFUSALS.inProgress }
>;

/** A refusal's words: always some for a chapter in progress. */
export interface RefusalText {
  (refusal: InProgress): string;
  (refusal: ChapterRefusal): string | null;
}

/**
 * Why a chapter may not be learned now, in words: the one place a
 * refusal's reason becomes text (R-269, R-270). The chapter in progress to
 * finish first, by its title, or without one when `titleOf` has none; that
 * the day's chapters are used; null for a chapter with nothing new, which
 * says nothing. Learn chapter, the chapter rows and the training screen's
 * empty state all say it through this.
 */
export function useChapterRefusalText(titleOf: TitleOf): RefusalText {
  const t = useTranslations();
  function text(refusal: InProgress): string;
  function text(refusal: ChapterRefusal): string | null;
  function text(refusal: ChapterRefusal): string | null {
    switch (refusal.reason) {
      case CHAPTER_REFUSALS.inProgress: {
        const title = titleOf(refusal.chapterId);
        return title === null
          ? t(refusal.reason)
          : t('training.chapter.finishFirst', { title });
      }
      case CHAPTER_REFUSALS.noneLeftToday:
        return t(refusal.reason);
      case CHAPTER_REFUSALS.nothingNew:
        return null;
    }
  }
  return text;
}
