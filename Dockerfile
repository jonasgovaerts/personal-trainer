# One Dockerfile, three images. Build with:
#   docker build --build-arg SERVICE=core  -t personal-trainer-core  .
#   docker build --build-arg SERVICE=food  -t personal-trainer-food  .
#   docker build --build-arg SERVICE=coach -t personal-trainer-coach .
ARG SERVICE=core

# Frontend: builds only the app for this service (runs natively on the build host).
FROM --platform=$BUILDPLATFORM node:20-alpine AS frontend-builder
ARG SERVICE
WORKDIR /frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ .
RUN npx tsc -p . && APP=$SERVICE npx vite build

# Backend: cross-compiles cmd/$SERVICE for the target architecture.
FROM --platform=$BUILDPLATFORM golang:1.26-alpine AS backend-builder
ARG SERVICE
ARG TARGETARCH
WORKDIR /app
RUN apk add --no-cache git
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN git log -1 --pretty=%B > commit.txt || echo "unknown" > commit.txt
RUN CGO_ENABLED=0 GOOS=linux GOARCH=$TARGETARCH go build -trimpath -o server ./cmd/$SERVICE

FROM alpine:3.21
ARG SERVICE
RUN apk add --no-cache ca-certificates tzdata && adduser -D -H -u 10001 app
WORKDIR /app
COPY --from=backend-builder /app/server .
COPY --from=backend-builder /app/commit.txt .
COPY --from=frontend-builder /frontend/dist/$SERVICE ./static
USER app
EXPOSE 8080
CMD ["./server"]
