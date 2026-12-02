// JSON-RPC 2.0 client (3 Dec 2026). Calls a server procedure by name, like a local function:
//   const weather = await rpc<RegionWeather[]>('weather.list');
// Read-only procedures only (see server/src/rpc). Game actions use the REST routes with action keys.
import { ApiError, api } from './apiClient.ts';

type RpcReply<T> = { jsonrpc: '2.0'; id: number; result?: T; error?: { code: number; message: string; data?: unknown } };

let nextId = 1;

export async function rpc<T>(method: string, params?: Record<string, unknown>): Promise<T> {
  const id = nextId++;
  const reply = await api.post<RpcReply<T>>('/rpc', { jsonrpc: '2.0', method, ...(params ? { params } : {}), id });
  if (reply.error) throw new ApiError(400, `RPC_${reply.error.code}`, `${reply.error.message} (${method})`);
  if (reply.id !== id || !('result' in reply)) throw new ApiError(502, 'RPC_BAD_REPLY', `Unexpected reply to ${method}`);
  return reply.result as T;
}
