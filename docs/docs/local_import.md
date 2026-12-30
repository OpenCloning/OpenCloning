---
description: Send sequences from local tools (desktop editors, scripts, plugins) to a locally running OpenCloning instance through the opt-in local import API.
---

# Local import API

OpenCloning can receive sequences from other tools running on the same computer
without going through the manual file upload form. Typical integrations are a
desktop sequence editor, a local script, or a plugin that wants to send a
vector, a selected region or a feature to OpenCloning.

The local import API is **disabled by default**. Enable it on the server with:

```bash
ENABLE_LOCAL_IMPORT=1
```

When enabled, the frontend config includes `"enableLocalImport": true`, and an
already-open OpenCloning tab polls the inbox (every two seconds) to import new
sequences automatically. Opening a `/?local_import=<token>` URL also loads the
sequence directly.

## Endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/local_import/ping` | Service probe (404 when the API is disabled) |
| `POST` | `/local_import/import` | Upload a GenBank/FASTA file (multipart `file`, optional `source_name`, `file_format`, `circularize`, `metadata`) |
| `GET` | `/local_import/inbox` | List undelivered import jobs |
| `GET` | `/local_import/job/{token}.json` | Get the cloning-strategy JSON for a job and mark it delivered |
| `POST` | `/local_import/ack/{token}` | Mark a job as delivered |
| `GET` | `/local_import/status` | Pending/retained job counts |

Import jobs are kept in memory for ten minutes and the newest 32 jobs are
retained. Uploads use the standard OpenCloning sequence size limit
(`MAX_SEQUENCE_FILE_SIZE_MB`, default 10 MB).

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

The API is intended for trusted local use and should only be exposed on a
loopback interface (`127.0.0.1`). It accepts uploaded sequence files only; it
does not read arbitrary paths from the server filesystem. Activation requires
explicitly setting `ENABLE_LOCAL_IMPORT=1`.
