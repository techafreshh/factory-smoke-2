const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');

const SERVER_PATH = path.join(__dirname, '..', 'server.js');

function get(port, urlPath) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path: urlPath }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') });
      });
    });
    req.on('error', reject);
  });
}

function startServer(portValue) {
  const env = { ...process.env };
  if (portValue === undefined) delete env.PORT;
  else env.PORT = portValue;

  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SERVER_PATH], { env });
    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGKILL');
      reject(new Error(`server did not start in time; stdout=${stdout} stderr=${stderr}`));
    }, 5000);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
      const match = /listening on port (\d+)/.exec(stdout);
      if (!settled && match) {
        settled = true;
        clearTimeout(timer);
        resolve({ child, port: Number(match[1]), stdout });
      }
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });
    child.on('exit', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(`server exited early with code ${code}; stderr=${stderr}`));
    });
  });
}

function stopServer(child) {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve();
      return;
    }
    child.once('exit', () => resolve());
    child.kill('SIGKILL');
  });
}

function reserveFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

test('invalid PORT values fall back to 8104 and serve /health', async () => {
  const invalidValues = [
    'Infinity',
    'NaN',
    'abc',
    '-1',
    '0',
    '3.14',
    '65536',
    '1e4',
    '0x1f90',
    '8104abc',
    ' ',
    undefined,
  ];

  for (const raw of invalidValues) {
    let started;
    try {
      started = await startServer(raw);
      assert.equal(started.port, 8104, `PORT=${String(raw)} should resolve to 8104`);
      const health = await get(8104, '/health');
      assert.equal(health.status, 200);
      assert.match(health.body, /"ok":true/);
    } finally {
      if (started) await stopServer(started.child);
    }
  }
});

test('valid PORT is honored and existing routes are unchanged', async () => {
  const port = await reserveFreePort();
  let started;
  try {
    started = await startServer(String(port));
    assert.equal(started.port, port);

    const health = await get(port, '/health');
    assert.equal(health.status, 200);
    assert.match(health.body, /"ok":true/);

    const unknown = await get(port, '/zzzzzz');
    assert.equal(unknown.status, 404);
    assert.match(unknown.body, /"error"/);
  } finally {
    if (started) await stopServer(started.child);
  }
});
