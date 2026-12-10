---
name: writing-docs
description: How to write and change the user documentation site (docs/, docs.opencloning.org, MkDocs Material). Use when adding or editing pages, images or navigation in docs/, when a feature change needs its docs updated, or when the docs build fails.
---

# Writing the docs

The site is a [Material for MkDocs](https://squidfunk.github.io/mkdocs-material/) project in `docs/`:

- `docs/mkdocs.yml`: configuration and the `nav` (the left menu). A new page must be added to `nav`.
- `docs/docs/`: the pages, one markdown file each. Supported cloning methods are in `docs/docs/methods/`.
- `docs/docs/assets/`: images, in subfolders by area (`assets/methods/`, `assets/assembler/`...).
- `docs/CONTRIBUTING.md`: more examples (banners, footer tips, search).

Check every change with `just docs-build`: a strict build, as CI runs it, that fails on broken links
and missing images (a page missing from `nav` is only reported). `just docs-serve` serves the site on port 8002.

## Text written once

- `index.md` and `running_your_own_instance.md` include sections of the root `README.md`, between
  `<!--...-start-->` / `<!--...-end-->` markers. Edit that text in the README. Links inside those sections
  must be absolute URLs: relative ones resolve against the README, not the docs site.
- Pages can include each other's sections the same way (`include-markdown` with `start`/`end` markers;
  see `syntax_builder.md` and `methods/golden_gate.md`).

## Links and images

- Use paths relative to the markdown file, to the `.md` file: `[Gibson](./methods/gibson.md)`,
  `![...](assets/foo.png)` from a top-level page, `![...](../assets/methods/foo.png)` from `methods/`.
  MkDocs rewrites them, and the strict build checks them. Never use root-absolute paths (`/assets/...`):
  each version is served from its own folder (`/3.1/`, `/dev/`).
- Raw HTML (`<img src=...>`) is not rewritten or checked: avoid it, or use the path relative to the
  page's URL (`methods/pcr.md` is served at `methods/pcr/`).
- Name images after the page or feature, in snake_case: `importing_sequences_drop.gif`,
  `assets/methods/gibson_assembly.gif`. Screenshots are PNG; animations are GIF.
- Size and caption images with the existing container (the `markdown` attribute renders the markdown inside):

```markdown
<div markdown style="max-width: 700px" class="img-container">
![Alt text that describes the image](../assets/methods/gibson_assembly.gif)
<div markdown class="img-footer">Optional caption, e.g. the credit and licence of a third-party figure</div>
</div>
```

- YouTube videos use the `video-sizer` / `video-wrapper` divs (see `docs/CONTRIBUTING.md`).

## Pages

- Start each page with front matter that has a `description:` (used for search engines and link previews).
  Add `hide: [toc]` for short pages.
- Use `###` headers for the questions or tasks a user would search for: they show up in the site search.
- Use admonitions (`!!! info "Title"`, `??? tip "Foldable"`) for notes and warnings.

## Versions and PRs

- Update the docs in the same PR as the feature they describe. A PR that only changes docs is titled
  `docs: ...`, which doesn't trigger a release.
- Merged docs go live at `docs.opencloning.org/dev/` straight away, and become `latest` with the next
  release (see `docs/README.md`).
