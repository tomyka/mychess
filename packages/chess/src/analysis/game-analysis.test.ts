import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { gamePositions } from '../pgn/game-positions';
import {
  analyseGame,
  terminalScore,
  type PositionEvaluation,
} from './game-analysis';

const cp = (value: number, best: string[] = []): PositionEvaluation => ({
  score: { kind: 'cp', cp: value },
  best,
});
const FENS = gamePositions([
  'e4',
  'e5',
  'Qh5',
  'Nc6',
  'Bc4',
  'Nf6',
  'Qxf7#',
]).map((p) => p.fen);

describe('terminalScore', () => {
  it('scores a checkmate as won for the side that mated', () => {
    expect(terminalScore(FENS[7] ?? '')).toEqual({
      kind: 'won',
      winner: 'white',
    });
  });
  it('scores a stalemate and bare kings as equal', () => {
    expect(terminalScore('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).toEqual({
      kind: 'cp',
      cp: 0,
    });
    expect(terminalScore('8/8/4k3/8/8/4K3/8/8 w - - 0 1')).toEqual({
      kind: 'cp',
      cp: 0,
    });
  });
  it('leaves a position still in play to the engine', () => {
    expect(terminalScore(FENS[0] ?? '')).toBeNull();
  });
});

describe('analyseGame', () => {
  const evaluations: PositionEvaluation[] = [
    cp(20, ['e2e4']),
    cp(30, ['g8f6']),
    cp(25, ['g1f3']),
    cp(0, ['b8c6']),
    cp(10, ['d2d4']),
    cp(10, ['g7g6', 'h5f3']), // before 3... Nf6: g6 was best
    { score: { kind: 'mate', moves: 1 }, best: ['h5f7'] },
    { score: { kind: 'won', winner: 'white' }, best: [] },
  ];

  it('labels each move and names the better move for a labelled one', () => {
    const analysis = analyseGame(FENS, evaluations);
    const nf6 = analysis.moves[6];
    expect(nf6?.label).toBe('blunder');
    expect(nf6?.best).toEqual({
      san: ['g6', 'Qf3'],
      from: 'g7',
      to: 'g6',
      score: { kind: 'cp', cp: 10 },
    });
    expect(analysis.moves[1]?.label).toBeNull();
    expect(analysis.moves[1]?.best).toBeNull();
  });

  it("keeps each position's score; the start has no move", () => {
    const analysis = analyseGame(FENS, evaluations);
    expect(analysis.moves[0]).toEqual({
      score: { kind: 'cp', cp: 20 },
      label: null,
      best: null,
    });
    expect(analysis.moves[7]?.score).toEqual({ kind: 'won', winner: 'white' });
  });

  it('counts the labels per side and gives the accuracy once complete', () => {
    const analysis = analyseGame(FENS, evaluations);
    expect(analysis.summary?.black.blunder).toBe(1);
    const { accuracy, ...counts } = analysis.summary?.white ?? {
      accuracy: -1,
    };
    expect(counts).toEqual({ inaccuracy: 0, mistake: 0, blunder: 0 });
    expect(accuracy).toBeGreaterThan(95);
    expect(analysis.summary?.black.accuracy).toBeLessThan(accuracy);
  });

  it('refuses more evaluations than positions', () => {
    expect(() => analyseGame(FENS.slice(0, 2), evaluations)).toThrow(
      RangeError,
    );
  });

  it('analyses only what is evaluated so far and has no summary yet', () => {
    const analysis = analyseGame(FENS, evaluations.slice(0, 3));
    expect(analysis.moves).toHaveLength(3);
    expect(analysis.summary).toBeNull();
  });

  it('analyses a move only when both its positions are evaluated', () => {
    const gaps = evaluations.map((e, ply) =>
      ply === 2 || ply === 5 ? undefined : e,
    );
    const analysis = analyseGame(FENS, gaps);
    expect(analysis.moves).toHaveLength(8);
    expect(analysis.moves[2]).toBeUndefined();
    expect(analysis.moves[3]).toEqual({
      score: { kind: 'cp', cp: 0 },
      label: null,
      best: null,
    });
    expect(analysis.moves[6]).toEqual({
      score: { kind: 'mate', moves: 1 },
      label: null,
      best: null,
    });
    expect(analysis.moves[7]?.score).toEqual({ kind: 'won', winner: 'white' });
    expect(analysis.summary).toBeNull();
  });

  it('has no summary while one position is missing, and the same analysis once none is', () => {
    const lastMissing = [...evaluations.slice(0, 7), undefined];
    expect(analyseGame(FENS, lastMissing).summary).toBeNull();
    const filled: (PositionEvaluation | undefined)[] = [...evaluations];
    expect(analyseGame(FENS, filled)).toEqual(analyseGame(FENS, evaluations));
  });
});

describe('analyseGame, a game that starts with Black to move', () => {
  const chess = new Chess(
    'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
  );
  const fens = [chess.fen()];
  for (const san of ['e5', 'Nf3', 'Nc6']) {
    chess.move(san);
    fens.push(chess.fen());
  }

  it('credits each move to the side that played it', () => {
    // Black's first move drops 380 centipawns; White's reply and Black's second keep the balance.
    const analysis = analyseGame(fens, [cp(20), cp(400), cp(390), cp(395)]);
    expect(analysis.moves[1]?.label).toBe('blunder');
    expect(analysis.summary?.black.blunder).toBe(1);
    expect(analysis.summary?.white.blunder).toBe(0);
    expect(analysis.summary?.black.accuracy).toBeLessThan(
      analysis.summary?.white.accuracy ?? 0,
    );
  });
});
