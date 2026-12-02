/**
 * A player's name as compared: composed letters (a decomposed "ė" matches a
 * composed one), trimmed, without case, the same in any locale.
 */
export const foldPlayerName = (name: string): string =>
  name.normalize('NFC').trim().toLowerCase();
