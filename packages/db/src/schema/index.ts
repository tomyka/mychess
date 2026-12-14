// The core tables, as drizzle-kit reads them (drizzle.config.ts; S5's are in
// assignment-schema.ts, S6's in training-schema.ts, the broadcast index's in
// broadcast-schema.ts), split by area.
export * from './accounts';
export * from './audit';
export * from './coaching';
export * from './game-analyses';
export * from './game-deviations';
export * from './game-sync';
export * from './imported-games';
export * from './rate-limits';
export * from './repertoires';
export * from './shares';
