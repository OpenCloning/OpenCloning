# OpenCloning documentation

A static site for [OpenCloning](https://opencloning.org), hosted at [docs.opencloning.org](https://docs.opencloning.org),
built with [Material for MkDocs](https://squidfunk.github.io/mkdocs-material/).

- `mkdocs.yml`: site configuration and navigation.
- `docs/`: the pages (markdown) and their images (`docs/assets/`).
- `overrides/`: theme overrides (SEO metadata, analytics).

Some pages include sections of the repository's root `README.md` (with `include-markdown`), so that text is
written only once.

## Running locally

From the root of the repository (the dependencies are the `docs` group of the [uv](https://docs.astral.sh/uv/) workspace in `python/`):

```bash
just docs-serve
```

Go to http://localhost:8003/ and you should see the page; it updates as you edit. `just docs-build` builds the
site in strict mode, as CI does, which fails on broken links and missing images.

## Versions and deployment

The site is versioned with [mike](https://github.com/jimporter/mike): one version per OpenCloning minor release
(`3.1`, `3.2`...), with `latest` pointing to the newest, plus `dev`, built from `master`. The workflow
`.github/workflows/docs-deploy.yml` pushes the built versions to the `gh-pages` branch of
[OpenCloning_docs](https://github.com/OpenCloning/OpenCloning_docs), which GitHub Pages serves.

- A push to `master` that changes the docs updates `dev`.
- A release updates its `X.Y` version and `latest`.
- Running the workflow by hand (from `master` or a release tag) deploys any version.

`gh-pages-root/` holds the files copied to the root of the `gh-pages` branch: the custom domain, `robots.txt`
(the deploy adds the sitemap of the `latest` version to it) and a 404 page that redirects unversioned links to `latest`.

## Adding content

There is some extra info in [CONTRIBUTING.md](./CONTRIBUTING.md).

## Content license

The content of this website is licensed under the [Creative Commons Attribution 4.0 International License](https://creativecommons.org/licenses/by/4.0),
except the figures credited to others, which keep their own license (given in their caption).
