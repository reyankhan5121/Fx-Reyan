import type { Config } from '@netlify/functions';
import { handleMarketRequest } from '../../server/market.ts';

export const config: Config = {
  path: '/api/market/*',
  method: 'GET',
};

export default function market(request: Request): Promise<Response> {
  return handleMarketRequest(new URL(request.url));
}
