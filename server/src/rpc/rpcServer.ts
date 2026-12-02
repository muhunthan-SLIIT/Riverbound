// JSON-RPC 2.0 (3 Dec 2026): Remote Procedure Calls next to the REST API. The browser calls a server
// function by NAME, e.g. {"jsonrpc":"2.0","method":"weather.list","id":1}, and gets back
// {"jsonrpc":"2.0","result":[...],"id":1}, as if it had called a local function.
// Spec: https://www.jsonrpc.org/specification
//
// Only READ-ONLY methods are offered here. Everything that changes coins, fish, hearts or progress stays on
// the REST routes with action keys (idempotency) and transactions. The methods call the same services as
// the REST routes, so the game rules live in one place.
//
// The dispatcher is a plain function that is given its methods (createRpcServer), so it can be tested
// without a database or HTTP.

export type JsonRpcId = string | number | null;
export type JsonRpcError = { code: number; message: string; data?: unknown };
export type JsonRpcResponse = { jsonrpc: '2.0'; id: JsonRpcId } & ({ result: unknown } | { error: JsonRpcError });

/** Standard error codes from the JSON-RPC 2.0 specification. */
export const RPC_ERRORS = {
  PARSE: { code: -32700, message: 'Parse error' },
  INVALID_REQUEST: { code: -32600, message: 'Invalid Request' },
  METHOD_NOT_FOUND: { code: -32601, message: 'Method not found' },
  INVALID_PARAMS: { code: -32602, message: 'Invalid params' },
  INTERNAL: { code: -32603, message: 'Internal error' },
} as const;

/** Thrown by a method when its params are wrong; becomes a -32602 error with this message. */
export class RpcParamsError extends Error {}

export type RpcMethod = { description: string; call: (params: unknown) => unknown };
export type RpcMethods = Record<string, RpcMethod>;

/** Most calls a single batch may contain (a batch is an array of calls in one request). */
export const MAX_BATCH = 10;

function errorResponse(id: JsonRpcId, error: JsonRpcError): JsonRpcResponse {
  return { jsonrpc: '2.0', id, error };
}

function validId(value: unknown): value is JsonRpcId {
  return value === null || typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value));
}

export function createRpcServer(methods: RpcMethods) {
  const all: RpcMethods = {
    ...methods,
    // Introspection: which procedures this server offers.
    'rpc.methods': {
      description: 'Lists the procedures this server offers.',
      call: () => Object.entries(all).map(([name, m]) => ({ name, description: m.description })),
    },
  };

  /** One call. Returns null for a notification (a call without an id), which gets no reply. */
  async function handleOne(request: unknown): Promise<JsonRpcResponse | null> {
    if (typeof request !== 'object' || request === null || Array.isArray(request)) return errorResponse(null, RPC_ERRORS.INVALID_REQUEST);
    const { jsonrpc, method, params, id } = request as Record<string, unknown>;
    const isNotification = !('id' in (request as object));
    const replyId: JsonRpcId = validId(id) ? id : null;
    if (jsonrpc !== '2.0' || typeof method !== 'string' || (!isNotification && !validId(id))) {
      return errorResponse(replyId, RPC_ERRORS.INVALID_REQUEST);
    }
    if (params !== undefined && (typeof params !== 'object' || params === null)) {
      return isNotification ? null : errorResponse(replyId, { ...RPC_ERRORS.INVALID_PARAMS, data: 'params must be an object or an array' });
    }
    const procedure = Object.hasOwn(all, method) ? all[method] : undefined;
    if (!procedure) return isNotification ? null : errorResponse(replyId, RPC_ERRORS.METHOD_NOT_FOUND);

    try {
      const result = await procedure.call(params);
      return isNotification ? null : { jsonrpc: '2.0', id: replyId, result: result ?? null };
    } catch (error) {
      if (isNotification) return null;
      if (error instanceof RpcParamsError) return errorResponse(replyId, { ...RPC_ERRORS.INVALID_PARAMS, data: error.message });
      console.error(JSON.stringify({ rpc: method, error: error instanceof Error ? error.message : String(error) }));
      return errorResponse(replyId, RPC_ERRORS.INTERNAL); // no internal details reach the browser
    }
  }

  /** A whole request body: one call, or a batch (array) of calls. null = nothing to send back. */
  async function handle(body: unknown): Promise<JsonRpcResponse | JsonRpcResponse[] | null> {
    if (!Array.isArray(body)) return handleOne(body);
    if (body.length === 0) return errorResponse(null, RPC_ERRORS.INVALID_REQUEST);
    if (body.length > MAX_BATCH) return errorResponse(null, { ...RPC_ERRORS.INVALID_REQUEST, data: `at most ${MAX_BATCH} calls per batch` });
    const replies = (await Promise.all(body.map(handleOne))).filter((r): r is JsonRpcResponse => r !== null);
    return replies.length > 0 ? replies : null;
  }

  return { handle, methodNames: () => Object.keys(all) };
}
