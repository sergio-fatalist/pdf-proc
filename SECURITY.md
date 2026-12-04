# Security

## Reporting a vulnerability

Please report vulnerabilities privately: repository **Security → Report a vulnerability**
(GitHub private vulnerability reporting). Do not open public issues for security problems.
You will get an answer within a week; fixes are released as a PATCH version.

Only the latest release is supported.

## How documents are handled

- **Desktop app**: documents are processed on the computer in a separate process; nothing is sent anywhere.
  The only network access is opening project links in the browser.
- **Web app**: an upload is processed in memory in an isolated worker that is terminated after the job
  or the timeout. Documents and stamp text are not stored and not logged. Upload size, page count, processing
  time, concurrency and per-IP request rate are limited (see README). Responses carry a strict
  Content-Security-Policy and `Cache-Control: no-store` for API results.
- The Docker image is distroless, runs as a non-root user and works with a read-only root filesystem and
  all capabilities dropped (`compose.yaml`).

For a public deployment put a TLS reverse proxy in front, set `TRUST_PROXY=1` there, and keep the limits.
The rate limiter is per process; run a single instance or add limiting at the proxy.
