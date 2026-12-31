"""Local import API for integrations with local desktop tools.

This module allows a local tool (for example a desktop sequence editor or a
local script) to send sequences to an OpenCloning instance running on the same
machine without going through the manual file upload UI.

Endpoints (all under ``/local_import``):

- ``GET  /local_import/ping`` - service probe (only when enabled)
- ``POST /local_import/import`` - multipart sequence upload -> job token + URL
- ``GET  /local_import/inbox`` - list jobs waiting to be picked up by the UI
- ``GET  /local_import/job/{token}.json`` - cloning strategy JSON for a job (read-only)
- ``POST /local_import/ack/{token}`` - mark a job as delivered after applying it
- ``GET  /local_import/status`` - pending/retained job counts

The feature is disabled by default and must be enabled with
``ENABLE_LOCAL_IMPORT=1`` (the local desktop distribution sets it). Jobs are
kept in memory for ten minutes and the newest 32 jobs are retained. Because the
job queue is in-process, run the server with a single worker when local import
is enabled (the gunicorn configuration enforces ``GUNICORN_WORKERS=1``).
"""

from __future__ import annotations

import io
import re
import secrets
import threading
import time
import warnings
from pathlib import Path
from urllib.parse import urlparse

from fastapi import File, Form, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse

from ..app_settings import settings
from ..get_router import get_router

router = get_router()

_JOB_TTL_SECONDS = 600
_MAX_JOBS = 32
_LOCK = threading.Lock()
_JOBS: dict[str, dict] = {}

_LOCAL_ORIGIN_HOSTS = {'127.0.0.1', 'localhost', '::1'}

_FORMAT_BY_EXT = {
    'gb': 'genbank',
    'gbk': 'genbank',
    'genbank': 'genbank',
    'ape': 'genbank',
    'fa': 'fasta',
    'fasta': 'fasta',
    'fna': 'fasta',
    'fas': 'fasta',
    'embl': 'embl',
    'dna': 'snapgene',
}


def _require_enabled() -> None:
    if not settings.ENABLE_LOCAL_IMPORT:
        raise HTTPException(404, 'Local import API is disabled (set ENABLE_LOCAL_IMPORT=1).')


def _request_host(request: Request) -> str:
    """Return the lowercased hostname of the ``Host`` header ('' when malformed)."""
    try:
        return (urlparse(f"//{request.headers.get('host', '')}").hostname or '').lower()
    except ValueError:
        return ''


def _frontend_base_url(request: Request) -> str:
    """Base URL used to build ``/?local_import=<token>`` links.

    Defaults to the address of the incoming request (the backend serves the
    frontend). Set ``LOCAL_IMPORT_FRONTEND_URL`` when the frontend is served
    from a separate origin.
    """
    return (settings.LOCAL_IMPORT_FRONTEND_URL or str(request.base_url)).rstrip('/')


def validate_local_import_origin(request: Request) -> None:
    """Reject requests that do not target a loopback host or come from non-local origins.

    Checking the ``Host`` header blocks DNS rebinding: a page on an
    attacker-controlled hostname that resolves to ``127.0.0.1`` sends same-origin
    ``GET`` requests without an ``Origin`` header. Local scripts/tools usually
    send no ``Origin`` header and are allowed (the server is intended to listen
    on loopback only). Browser requests from other websites are rejected before
    the request body is read or any job state is changed, because CORS headers
    alone do not prevent the side effect.
    """
    if _request_host(request) not in _LOCAL_ORIGIN_HOSTS:
        raise HTTPException(403, 'Local import API only accepts requests for local hosts.')
    origin = request.headers.get('origin')
    if origin is None:
        return
    parsed = urlparse(origin)
    if parsed.scheme not in {'http', 'https'} or (parsed.hostname or '').lower() not in _LOCAL_ORIGIN_HOSTS:
        raise HTTPException(403, 'Local import API only accepts requests from local origins or local tools.')


def _cleanup_locked() -> None:
    now = time.time()
    expired = [t for t, j in _JOBS.items() if now - j['created'] > _JOB_TTL_SECONDS]
    for t in expired:
        _JOBS.pop(t, None)
    if len(_JOBS) > _MAX_JOBS:
        oldest = sorted(_JOBS, key=lambda t: _JOBS[t]['created'])[: len(_JOBS) - _MAX_JOBS]
        for t in oldest:
            _JOBS.pop(t, None)


def _safe_name(name: str | None, fallback: str = 'sequence') -> str:
    value = re.sub(r'\s+', '_', (name or '').strip())
    value = re.sub(r'[^A-Za-z0-9_.-]', '_', value).strip('._')
    return value[:60] or fallback


def _strategy_from_upload(
    filename: str,
    content: bytes,
    file_format: str | None = None,
    circularize: bool = False,
    source_name: str | None = None,
) -> tuple[dict, list, list]:
    """Parse an uploaded sequence file into an OpenCloning cloning strategy JSON."""
    from opencloning.dna_functions import (
        custom_file_parser,
        format_sequence_genbank,
        read_dsrecord_from_json,
    )
    from opencloning.pydantic_models import BaseCloningStrategy
    from opencloning_linkml.datamodel import SequenceFileFormat, UploadedFileSource

    if not content:
        raise HTTPException(422, 'Uploaded file is empty.')

    ext = Path(filename or 'upload.gb').suffix.lower().lstrip('.')
    fmt = (file_format or _FORMAT_BY_EXT.get(ext) or '').strip().lower()
    if fmt not in {'genbank', 'fasta', 'embl', 'snapgene'}:
        raise HTTPException(
            422,
            f"Unsupported sequence format for '{filename}'. Supported: .gb/.gbk/.fa/.fasta/.embl/.dna",
        )

    if fmt == 'snapgene':
        stream = io.BytesIO(content)
    else:
        stream = io.StringIO(content.decode('utf-8', errors='replace'))

    try:
        with warnings.catch_warnings():
            warnings.simplefilter('ignore')
            dseqs = list(custom_file_parser(stream, fmt, bool(circularize)))
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(422, f'Could not parse {filename}: {exc}') from exc

    if not dseqs:
        raise HTTPException(422, f'No sequences found in {filename}.')

    clean_source_name = _safe_name(source_name, '') if source_name else None
    sources = []
    sequences = []
    lengths = []
    circular_flags = []
    for i, dseq in enumerate(dseqs):
        # OpenCloning requires positive ids; a source and its output sequence share the same id.
        record_id = i + 1
        source = UploadedFileSource(
            id=record_id,
            sequence_file_format=SequenceFileFormat(fmt),
            file_name=filename or f'upload.{ext or "gb"}',
            circularize=bool(circularize),
            coordinates=None,
        ).model_copy(update={'index_in_file': i})
        name_override = clean_source_name if (clean_source_name and len(dseqs) == 1) else None
        try:
            text_file_sequence = format_sequence_genbank(dseq, name_override)
            text_file_sequence.id = record_id
            dseq.id = str(record_id)
            read_dsrecord_from_json(text_file_sequence)
        except Exception as exc:  # noqa: BLE001
            raise HTTPException(422, f'Could not convert {filename} to OpenCloning sequence: {exc}') from exc
        sources.append(source)
        sequences.append(text_file_sequence)
        lengths.append(len(dseq))
        circular_flags.append(bool(getattr(dseq, 'circular', False)))

    strategy = BaseCloningStrategy(
        sequences=sequences,
        sources=sources,
        primers=[],
        description='Imported from a local tool',
        files=None,
    ).model_dump(mode='json')
    return strategy, lengths, circular_flags


@router.get('/local_import/ping')
def ping(request: Request) -> dict:
    """Probe whether the local import API is enabled."""
    _require_enabled()
    validate_local_import_origin(request)
    return {'ok': True, 'service': 'opencloning-local', 'local_import': True}


@router.post('/local_import/import')
async def import_sequence(
    request: Request,
    file: UploadFile = File(...),
    source_name: str | None = Form(None),
    file_format: str | None = Form(None),
    circularize: bool = Form(False),
    metadata: str | None = Form(None),
) -> dict:
    """Receive a sequence file from a local tool and queue it for the UI."""
    _require_enabled()
    validate_local_import_origin(request)
    content = await file.read()
    max_bytes = int(settings.MAX_SEQUENCE_FILE_SIZE_MB) * 1024 * 1024
    if len(content) > max_bytes:
        raise HTTPException(413, f'File too large (max {max_bytes // (1024 * 1024)} MB).')

    strategy, lengths, circular_flags = _strategy_from_upload(
        file.filename or 'sequence.gb',
        content,
        file_format=file_format,
        circularize=circularize,
        source_name=source_name,
    )
    token = secrets.token_hex(8)
    base = _frontend_base_url(request)
    url = f'{base}/?local_import={token}'
    clean_source_name = _safe_name(source_name, Path(file.filename or 'sequence').stem)
    with _LOCK:
        _cleanup_locked()
        _JOBS[token] = {
            'token': token,
            'created': time.time(),
            'delivered': False,
            'filename': file.filename or 'sequence.gb',
            'source_name': clean_source_name,
            'url': url,
            'strategy': strategy,
            'metadata': metadata or '',
            'sequences': len(lengths),
            'lengths': lengths,
            'circular': circular_flags,
        }
    return {
        'ok': True,
        'token': token,
        'url': url,
        'filename': file.filename,
        'source_name': clean_source_name,
        'sequences': len(lengths),
        'lengths': lengths,
        'circular': circular_flags,
    }


@router.get('/local_import/inbox')
def inbox(request: Request) -> dict:
    """Return undelivered jobs; polled by an already-open OpenCloning tab."""
    _require_enabled()
    validate_local_import_origin(request)
    base = _frontend_base_url(request)
    with _LOCK:
        _cleanup_locked()
        jobs = [
            {
                'token': t,
                'filename': j['filename'],
                'source_name': j['source_name'],
                'created': j['created'],
                'url': f'{base}/?local_import={t}',
                'sequences': j['sequences'],
                'lengths': j['lengths'],
                'circular': j['circular'],
            }
            for t, j in _JOBS.items()
            if not j['delivered']
        ]
    return {'ok': True, 'count': len(jobs), 'jobs': jobs}


@router.get('/local_import/job/{token}.json')
def job_strategy(token: str, request: Request) -> JSONResponse:
    """Serve a strategy JSON without changing its delivery state.

    The client must call ``POST /local_import/ack/{token}`` after successfully
    applying the strategy, so a failed download/application remains retryable.
    """
    _require_enabled()
    validate_local_import_origin(request)
    with _LOCK:
        _cleanup_locked()
        job = _JOBS.get(token)
        if job is None:
            raise HTTPException(404, 'Local import job not found or expired.')
        strategy = job['strategy']
    return JSONResponse(strategy)


@router.post('/local_import/ack/{token}')
def ack(token: str, request: Request) -> dict:
    """Mark a local import job as delivered after the client applied it."""
    _require_enabled()
    validate_local_import_origin(request)
    with _LOCK:
        job = _JOBS.get(token)
        if job is not None:
            job['delivered'] = True
    return {'ok': True}


@router.get('/local_import/status')
def status(request: Request) -> dict:
    """Return pending and retained job counts (mainly for diagnostics)."""
    _require_enabled()
    validate_local_import_origin(request)
    with _LOCK:
        _cleanup_locked()
        pending = sum(1 for j in _JOBS.values() if not j['delivered'])
        return {'ok': True, 'pending': pending, 'jobs': len(_JOBS)}
