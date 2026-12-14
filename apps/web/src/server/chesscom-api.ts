import 'server-only';
import { readWebEnv } from './env';

/** The configured Chess.com API origin (#436); none leaves the clients' default. */
export function chesscomBaseUrl(): { baseUrl?: string } {
  const { CHESSCOM_API_URL } = readWebEnv();
  return CHESSCOM_API_URL === undefined ? {} : { baseUrl: CHESSCOM_API_URL };
}
