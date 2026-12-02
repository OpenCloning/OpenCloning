# Dev container

Isolated development environment for OpenCloning: the app container, its own Postgres, a pLannotate server, and a firewall that only allows the hosts the project needs.

The pLannotate server (`manulera/plannotate-api-v2`) is what the cloning API uses to annotate sequences: the app container has `PLANNOTATE_URL=http://plannotate:8000`, so "Annotate features" works with `just dev-api-cloning`. Its image is only built for amd64 for now; on Apple Silicon it runs under emulation, which is slower.

```sh
devcontainer up --workspace-folder .
devcontainer exec --workspace-folder . bash
```

Once inside, `check-isolation.sh` should report no failures.

## Known issue: `additional privileges requested`

With recent Docker versions, building the dev container can fail straight away with:

```
additional privileges requested: pass "--allow=fs.read=.../Dockerfile-with-features" to grant requested privileges
```

This is a Docker Compose bug, not a problem with this configuration. Since Buildx v0.37.2, Compose builds refuse to read a Dockerfile outside the build context, and the Dev Containers tooling always generates one in a temporary folder. It is fixed upstream in [docker/compose#14325](https://github.com/docker/compose/pull/14325) and goes away once your Docker Desktop includes that Compose release.

Until then, set this variable in the shell you build from:

```sh
BUILDX_BAKE_ENTITLEMENTS_FS=0 devcontainer up --workspace-folder .
```

If you use VS Code's "Reopen in Container", export the variable in your shell profile (`~/.zshrc` on macOS) and restart VS Code.

The variable turns off a Docker security check for all Compose builds, so remove it from your profile once Docker is updated. `COMPOSE_BAKE=false` does not help: Compose 5 always builds this way.
