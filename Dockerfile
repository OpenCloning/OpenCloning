ARG FRONTEND_TAG="prod"
ARG BACKEND_TAG="prod"

FROM manulera/opencloningfrontend:${FRONTEND_TAG} AS frontend

FROM manulera/opencloningbackend:${BACKEND_TAG} AS backend
WORKDIR /home/backend
# Owned by root, like the rest of the app: the nonroot user that runs it cannot modify it
COPY --from=frontend --chown=0:0 /build ./frontend

ENV SERVE_FRONTEND=1
ENV BACKEND_URL="/"
ENV SHOW_APP_BAR=true
ENV NO_EXTERNAL_REQUESTS=false
ENV ENABLE_PLANNOTATE=false
ENV ENABLE_ASSEMBLER=false

ARG OPENCLONING_VERSION=""
ENV OPENCLONING_VERSION=${OPENCLONING_VERSION}

# The backend image is distroless (no shell): its user (nonroot) and CMD (gunicorn) are kept
