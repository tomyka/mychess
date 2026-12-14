/**
 * The origins an account client (Lichess games #435, Chess.com #436) may be
 * pointed at: an https host with an optional port, or http on 127.0.0.1 or
 * localhost (a fake in tests); no path, query, credentials or trailing
 * slash. The server's environment parses each client's base URL with it.
 */
import { z } from 'zod';

const API_ORIGIN =
  /^(https:\/\/[a-z0-9][a-z0-9.-]*|http:\/\/(127\.0\.0\.1|localhost))(:[0-9]{1,5})?$/;

/** The schema of an origin, refusing with `message` (it names no value). */
export const apiOriginSchema = (message: string): z.ZodString =>
  z.string(message).regex(API_ORIGIN, message);
