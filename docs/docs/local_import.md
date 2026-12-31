---
description: Send sequences from local tools (desktop editors, scripts, plugins) to a locally running OpenCloning instance through the opt-in local import API.
---

# Local import API

OpenCloning can receive sequences from other tools running on the same computer
without going through the manual file upload form. Typical integrations are a
desktop sequence editor, a local script, or a plugin that wants to send a
vector, a selected region or a feature to OpenCloning.

The local import API is **disabled by default**. Enable it on the server with
`ENABLE_LOCAL_IMPORT=1`. The variable must reach the server process: export it
in the shell (or put it on the server launch command), and pass it with `-e` in
Docker.

```bash
export ENABLE_LOCAL_IMPORT=1
uvicorn opencloning.main:app --host 127.0.0.1 --port 8000 --workers 1
# Docker
docker run -e ENABLE_LOCAL_IMPORT=1 -p 8000:8000 manulera/opencloning
```

When enabled, the frontend config includes `"enableLocalImport": true`, and an
already-open OpenCloning tab polls the inbox (every two seconds) to import new
sequences automatically. Opening a `/?local_import=<token>` URL also loads the
sequence directly. Job links use the address of the incoming request; when the
frontend is served from a separate origin (for example separate containers), set
`LOCAL_IMPORT_FRONTEND_URL` (e.g. `http://localhost:3000`) so the links open the
frontend. An already-open frontend can always import through the inbox.

## Endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/local_import/ping` | Service probe (404 when the API is disabled) |
| `POST` | `/local_import/import` | Upload a GenBank/FASTA file (multipart `file`, optional `source_name`, `file_format`, `circularize`, `metadata`) |
| `GET` | `/local_import/inbox` | List undelivered import jobs |
| `GET` | `/local_import/job/{token}.json` | Get the cloning-strategy JSON for a job (read-only) |
| `POST` | `/local_import/ack/{token}` | Mark a job as delivered after the client applied it |
| `GET` | `/local_import/status` | Pending/retained job counts |

Import jobs are kept in memory for ten minutes and the newest 32 jobs are
retained. Uploads use the standard OpenCloning sequence size limit
(`MAX_SEQUENCE_FILE_SIZE_MB`, default 10 MB).

The frontend acknowledges a job (`POST /local_import/ack/<token>`) only after the
strategy has been successfully applied to the canvas, so a failed download or
application leaves the job in the inbox for a retry. Reading
`/local_import/job/<token>.json` does not change the delivery state.

!!! note "Single-worker requirement"
    Jobs are stored in process memory. When local import is enabled, run the
    server with a single worker (the project's gunicorn configuration forces
    `GUNICORN_WORKERS=1` whenever `ENABLE_LOCAL_IMPORT` is truthy). With multiple
    workers, a token created by one worker would not be found by another.

## Example

```bash
curl -X POST http://127.0.0.1:8000/local_import/import \
  -F source_name=MyVector \
  -F file=@vector.gb
```

The response contains the token and a URL that can be opened in the browser:

```json
{
  "ok": true,
  "token": "1a2b3c4d5e6f7788",
  "url": "http://127.0.0.1:8000/?local_import=1a2b3c4d5e6f7788",
  "filename": "vector.gb",
  "source_name": "MyVector",
  "sequences": 1,
  "lengths": [6862],
  "circular": [true]
}
```

If an OpenCloning tab is already open, it picks up the sequence from
`/local_import/inbox` and adds it to the Cloning canvas (or uses it to replace
the empty placeholder). To extract a feature or a region before sending, do it
in the calling tool and upload the resulting GenBank file.

## Security notes

!!! warning "Trusted local use only"
    The API is intended for trusted local use and should only be exposed on a
    loopback interface (`127.0.0.1`). It accepts uploaded sequence files only; it
    does not read arbitrary paths from the server filesystem. Activation requires
    explicitly setting `ENABLE_LOCAL_IMPORT=1`.

    Every request must target a loopback `Host` header (`localhost`, `127.0.0.1`
    or `::1`); any other `Host` is rejected with HTTP 403. This blocks
    DNS-rebinding pages, which send same-origin `GET` requests without an
    `Origin` header. Browser requests whose `Origin` is not a loopback address
    are rejected as well, before the upload is parsed or job state is changed.
    Requests without an `Origin` header (local scripts, desktop tools and the
    command-line bridge) are allowed, which is why binding to loopback remains
    essential.
