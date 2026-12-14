# factory-smoke-2

An in-memory URL shortener served by a single plain-Node HTTP server. Zero
dependencies: `server.js` uses only the `node:http` and `node:crypto`
built-in modules.

## Why it exists

This is the second factory smoke test: a minimal reference product used to
exercise the pi-dark-factory pipeline end to end. The black-box acceptance
contract lives in [`PRD.md`](PRD.md) and is enforced by the factory's
runtime and holdout gates.

## Quickstart

Prerequisites: [Node.js](https://nodejs.org/) on your `PATH`. There is no
`package.json` and no dependencies, so there is no install step.

```bash
git clone https://github.com/techafreshh/factory-smoke-2.git
cd factory-smoke-2
node server.js
```

The server prints `listening on port 8104` and is ready at
`http://localhost:8104`.

## Usage

### Health check

```bash
curl http://localhost:8104/health
# {"ok":true}
```

### Shorten a URL

Send a JSON body with an absolute `http` or `https` URL:

```bash
curl -X POST http://localhost:8104/shorten \
  -H 'Content-Type: application/json' \
  -d '{"url":"https://example.com"}'
# {"code":"k3f9qz"}
```

The id is always exactly 6 lowercase alphanumeric characters (`[a-z0-9]`).
Shortening the same URL again returns the same `code` for the lifetime of the
process.

### Follow a short link

```bash
curl -i http://localhost:8104/k3f9qz
# HTTP/1.1 302 Found
# Location: https://example.com
```

Each served redirect increments the hit count for that id.

### Read stats for a code

```bash
curl http://localhost:8104/codes/k3f9qz
# {"code":"k3f9qz","url":"https://example.com","hits":1}
```

`hits` is the number of redirects served for that id since the process
started.

### Errors

All errors are JSON with an `error` message:

| Status | Body |
| --- | --- |
| `400` | `{"error":"invalid JSON"}`, `{"error":"missing url"}`, or `{"error":"url must be an absolute http(s) url"}` |
| `413` | `{"error":"body too large"}` — request body exceeds 64 KiB |
| `404` | `{"error":"unknown id"}` for unknown ids, `{"error":"not found"}` for unknown routes or methods |

## Configuration

The server reads a single environment variable:

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `8104` | TCP port the HTTP server listens on. Unset or invalid values (non-numeric, non-integer, or outside `1`–`65535`) fall back to `8104`. |

Start on a different port:

```bash
PORT=9000 node server.js
```

## Limitations

- State is held in memory only; all codes, mappings, and hit counts are lost
  when the process restarts.
- No persistence, database, or cache backend.
- No custom aliases, listing, or deletion endpoints.
- No authentication, rate limiting, or CORS headers.
- No web UI; the product is a JSON/redirect HTTP API only.
- Request bodies on `POST /shorten` are capped at 64 KiB.

## Architecture

The entire product is [`server.js`](server.js): an `http.createServer`
dispatcher calling three route handlers — `handleShorten`, `handleRedirect`,
and `handleStats` — over in-memory `Map` instances (`urlToId`, `idToUrl`,
and `hits`). `PRD.md` holds the behavioral acceptance contract.
