// JSON-RPC 2.0 dispatcher: results, the standard errors, notifications and batches.
// Uses fake methods, so it needs no database or HTTP.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_BATCH, RpcParamsError, createRpcServer } from '../src/rpc/rpcServer.ts';

const rpc = createRpcServer({
  'math.add': {
    description: 'Adds two numbers.',
    call: (params) => {
      const p = params as { a?: unknown; b?: unknown } | undefined;
      if (typeof p?.a !== 'number' || typeof p.b !== 'number') throw new RpcParamsError('a and b must be numbers');
      return p.a + p.b;
    },
  },
  'slow.hello': { description: 'Async result.', call: async () => 'hello' },
  'broken.method': {
    description: 'Fails inside.',
    call: () => {
      throw new Error('secret database detail');
    },
  },
});

describe('JSON-RPC 2.0', () => {
  it('calls a procedure by name and returns its result with the same id', async () => {
    assert.deepEqual(await rpc.handle({ jsonrpc: '2.0', method: 'math.add', params: { a: 2, b: 3 }, id: 7 }), { jsonrpc: '2.0', id: 7, result: 5 });
    assert.deepEqual(await rpc.handle({ jsonrpc: '2.0', method: 'slow.hello', id: 'x' }), { jsonrpc: '2.0', id: 'x', result: 'hello' });
  });

  it('uses the standard error codes', async () => {
    const notFound = await rpc.handle({ jsonrpc: '2.0', method: 'no.such', id: 1 });
    assert.equal((notFound as { error: { code: number } }).error.code, -32601);
    const badParams = await rpc.handle({ jsonrpc: '2.0', method: 'math.add', params: { a: 'two' }, id: 2 });
    assert.equal((badParams as { error: { code: number } }).error.code, -32602);
    const badRequest = await rpc.handle({ method: 'math.add', id: 3 }); // missing "jsonrpc": "2.0"
    assert.equal((badRequest as { error: { code: number } }).error.code, -32600);
    assert.equal(((await rpc.handle('hello')) as { error: { code: number } }).error.code, -32600);
  });

  it('hides internal error details from the caller', async (t) => {
    t.mock.method(console, 'error', () => undefined);
    const reply = (await rpc.handle({ jsonrpc: '2.0', method: 'broken.method', id: 4 })) as { error: { code: number; message: string } };
    assert.equal(reply.error.code, -32603);
    assert.equal(JSON.stringify(reply).includes('secret'), false);
  });

  it('cannot reach object built-ins as methods', async () => {
    const reply = (await rpc.handle({ jsonrpc: '2.0', method: 'constructor', id: 5 })) as { error: { code: number } };
    assert.equal(reply.error.code, -32601);
  });

  it('sends no reply to a notification (a call without an id)', async () => {
    assert.equal(await rpc.handle({ jsonrpc: '2.0', method: 'math.add', params: { a: 1, b: 1 } }), null);
  });

  it('answers a batch in one reply and limits its size', async () => {
    const replies = await rpc.handle([
      { jsonrpc: '2.0', method: 'math.add', params: { a: 1, b: 2 }, id: 1 },
      { jsonrpc: '2.0', method: 'math.add', params: { a: 1, b: 1 } }, // notification: no reply
      { jsonrpc: '2.0', method: 'no.such', id: 2 },
    ]);
    assert.ok(Array.isArray(replies));
    assert.equal(replies.length, 2);
    assert.deepEqual(replies[0], { jsonrpc: '2.0', id: 1, result: 3 });
    const tooMany = Array.from({ length: MAX_BATCH + 1 }, (_, i) => ({ jsonrpc: '2.0', method: 'slow.hello', id: i }));
    assert.equal(((await rpc.handle(tooMany)) as { error: { code: number } }).error.code, -32600);
  });

  it('lists its procedures (rpc.methods)', async () => {
    const reply = (await rpc.handle({ jsonrpc: '2.0', method: 'rpc.methods', id: 9 })) as { result: { name: string }[] };
    assert.deepEqual(reply.result.map((m) => m.name).sort(), ['broken.method', 'math.add', 'rpc.methods', 'slow.hello']);
  });
});
