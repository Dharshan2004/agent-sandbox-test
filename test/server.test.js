const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createApp } = require('../src/server');

test('HTTP API supports the full voting flow', async (t) => {
  const server = http.createServer(createApp()).listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (path, method = 'GET', body) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };

  const created = await call('/elections', 'POST', { title: 'Mayor', candidates: ['Kim', 'Lee'] });
  assert.equal(created.status, 201);
  const { id, candidates } = created.body;

  assert.equal((await call(`/elections/${id}/votes`, 'POST', { voterId: 'x', candidateId: candidates[1].id })).status, 201);
  assert.equal((await call(`/elections/${id}/votes`, 'POST', { voterId: 'x', candidateId: candidates[0].id })).status, 409);
  assert.equal((await call(`/elections/${id}/close`, 'POST')).status, 200);

  const results = await call(`/elections/${id}/results`);
  assert.deepEqual(results.body.winners, ['Lee']);
  assert.equal(results.body.status, 'closed');
  assert.equal((await call('/elections/unknown')).status, 404);
});
