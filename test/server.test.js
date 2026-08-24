'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../src/server');

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
}

function close(server) {
  return new Promise(resolve => server.close(resolve));
}

function getJson(port, pathname) {
  return new Promise((resolve, reject) => {
    require('http').get({ hostname: '127.0.0.1', port, path: pathname }, response => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', chunk => { body += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, value: JSON.parse(body) }));
    }).on('error', reject);
  });
}

test('agent manifest and search endpoints expose normalized skills', async t => {
  const server = createServer();
  const port = await listen(server);
  t.after(() => close(server));

  const manifest = await getJson(port, '/api/skills/manifest?paths=0');
  assert.equal(manifest.status, 200);
  assert.equal(manifest.value.schema, 'ai-skill-manifest');
  assert.ok(Array.isArray(manifest.value.skills));
  assert.equal(manifest.value.skills.some(skill => Object.hasOwn(skill, 'path')), false);

  const search = await getJson(port, '/api/skills/search?q=gsap&limit=3&paths=0');
  assert.equal(search.status, 200);
  assert.ok(search.value.count <= 3);
  assert.match(search.value.context, /Relevant local skills/);
});
