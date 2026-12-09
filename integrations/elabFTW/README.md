

To use the OpenCloning images built from this repository instead of the published ones, from the root of the repository:

```bash
just docker-build-elabftw
just docker-serve-elabftw
```

The data (uploads, exports, cache and database) is kept in `data/` in this folder, which is gitignored.
Delete it to start from scratch.

The eLabFTW container runs as a non-root user (`ELABFTW_UID`:`ELABFTW_GID`, default 1000:1000), which must own
the folders it mounts. `just docker-serve-elabftw` runs it as your user and creates the folders as you.
To do the same with docker compose, from this folder:

```bash
mkdir -p data/web data/exports data/cache data/mysql
ELABFTW_UID=$(id -u) ELABFTW_GID=$(id -g) docker compose up -d
```

Then, the first time, set up the database:

```bash
docker exec elabftw bin/init db:install
docker exec -it elabftw bin/console db:update
```

## Test data

`setup_elabftw.py` creates, through the API, the basics to try the integration: the resource types
(plasmid, oligo, strain, allele, locus), an empty resource template for each (`plasmid-temp`, ...),
two plasmids with a GenBank file attached, and a few primers. It also stores the strategy in
`historical_plannotate_source.json` (old schema, with an `AnnotationSource`) the way the frontend saves
sequences (GenBank file + history JSON), to test loading histories with sources that are no longer in the model:
`pFA6a-kanMX6-plannotate-child-only` (only the annotated sequence saved), and `pFA6a-kanMX6-plannotate-parent`
then `pFA6a-kanMX6-plannotate-child` (the parent saved first, then the child, linked to it). It asks for an API key, which you create
in eLabFTW in **My account > API keys** (with read/write access). Run it again at any time: whatever
already exists is left alone.

```bash
just setup-elabftw
# or, from this folder: uv run setup_elabftw.py [--url https://localhost]
```

## Using the frontend dev server

If you want to be able to interact with the application via the dev server of the frontend:

* Set the right env vars in the frontend repository
* In the docker yaml:
```
- ALLOW_ORIGIN=http://localhost:3000  # the dev server origin, '*' is not allowed
- ALLOW_METHODS=GET, POST, PATCH, DELETE
- ALLOW_HEADERS=Content-Type, Authorization, Location
```
