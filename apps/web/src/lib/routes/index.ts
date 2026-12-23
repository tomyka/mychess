/**
 * The app's pages by what they are for. The paths themselves are Next's
 * file-system routes under `src/app`; this is the one place code names them.
 * Each feature's link builders and query readers live in their own module
 * here (#510); everything outside this folder imports from this entry,
 * never from the parts.
 */
export { firstValue, type SearchParams } from './shared';
export { ROUTES, SETTINGS_SCREENS } from './paths';
export * from './invite';
export * from './settings';
export * from './coach';
export * from './repertoires';
export * from './training';
export * from './games';
export * from './players';
