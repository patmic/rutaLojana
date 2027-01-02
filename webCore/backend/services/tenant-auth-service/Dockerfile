# syntax=docker/dockerfile:1
# Contexto: ./backend
FROM golang:1.27-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY shared ./shared
COPY services/tenant-auth-service ./services/tenant-auth-service
RUN --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/app ./services/tenant-auth-service

FROM alpine:3
RUN adduser -D -H -u 10001 app
COPY --from=build /out/app /usr/local/bin/tenant-auth-service
USER app
EXPOSE 8000
ENTRYPOINT ["/usr/local/bin/tenant-auth-service"]
