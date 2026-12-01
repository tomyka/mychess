/**
 * R-54: the other answers the player's repertoires give in a position,
 * named so the panel can say where.
 */
import { isPlayerMove, type RepertoireGraph } from '../repertoire/graph';
import type { TrainingRepertoire } from './scope';

export interface OtherAnswer {
  readonly repertoireId: string;
  readonly san: string;
}

const answerIn = (
  graph: RepertoireGraph,
  fromKey: string,
): string | undefined =>
  graph.moves.find((m) => m.from === fromKey && isPlayerMove(graph, m))?.san;

/**
 * The player's other held repertoires (paused included) that play something
 * other than `san` at `fromKey`. The drill's own repertoire, `ownId`, is
 * never among them: it asks its own move (R-54).
 */
export function twoAnswers(
  fromKey: string,
  san: string,
  ownId: string,
  repertoires: readonly Pick<TrainingRepertoire, 'id' | 'graph'>[],
): OtherAnswer[] {
  return repertoires.flatMap((r) => {
    if (r.id === ownId) return [];
    const other = answerIn(r.graph, fromKey);
    return other === undefined || other === san
      ? []
      : [{ repertoireId: r.id, san: other }];
  });
}
