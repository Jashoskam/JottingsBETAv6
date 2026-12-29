> **Production policy update:** The primary web container no longer includes a compiler or executes arbitrary user scripts. The local compiler instructions below apply only to development or an independently isolated worker. Hosted code execution requires an authenticated HTTPS worker and cannot fall back to the web host. See PRODUCTION_READINESS.md.

# Code Runner Environment Pre-configuration & Timeout Guide

This guide details how to pre-configure, verify, and tune the execution container environment for native C, C++, and Python code execution in Jottings.

---

## 1. Container Pre-Configuration (Dockerfile)

When deploying to Docker, Cloud Run, Kubernetes, or containerized environments, the execution container must have GCC, G++, and Python installed and accessible in `PATH`.

A ready-to-use `Dockerfile` is provided in the repository root:

```dockerfile
FROM node:20-bullseye-slim

ENV DEBIAN_FRONTEND=noninteractive

# Pre-configure GCC & G++ compilers along with build essentials
RUN apt-get update -y && \
    apt-get install -y --no-install-recommends \
        gcc \
        g++ \
        build-essential \
        python3 \
        ca-certificates && \
    apt-get clean && \
    rm -rf /var/lib/apt/lists/*

# Verify compilers are accessible in PATH
RUN which gcc && gcc --version && which g++ && g++ --version

WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

EXPOSE 3000
CMD ["npm", "start"]
```

---

## 2. Automated Setup & Verification Scripts

This project includes automated setup and verification utilities:

1. **Verify or install compilers via npm script:**
   ```bash
   npm run setup:runner
   ```
   This executes `scripts/setup-runner-env.ts`, verifying that `gcc` and `g++` are installed, printing their versions, and running a test compilation.

2. **Automated bash installation script:**
   ```bash
   bash scripts/ensure-gcc.sh
   ```
   Supports `apt-get` (Debian/Ubuntu), `apk` (Alpine), `yum` (RHEL/CentOS), and `brew` (macOS).

3. **Runtime Self-Healing in `server.ts`:**
   When the server boots, `ensureCompilerEnvironment()` runs automatically. If `gcc` is missing from the environment, it attempts to install it via non-interactive package management.
   You can inspect runner status anytime:
   ```bash
   curl http://localhost:3000/api/system/runner-status
   ```

---

## 3. Resolving "Execution timed out (X.0s limit)"

### Why Execution Times Out
1. **Unclosed or Waiting STDIN (`scanf`, `cin`, `getchar`, `input()`)**:
   Programs that request standard input block waiting for user input. In unbuffered process executions without stdin closure, the program waits indefinitely until the execution safety timer expires.
2. **Infinite Loops or Long Computations (`while (1)`, exponential recursion)**:
   Code that never terminates is automatically killed by the runner's watchdog timer to prevent container resource exhaustion.
3. **Short Timeout Limit**:
   Complex algorithms or nested loops may require more than the former 6.0s default limit.

### Solutions & Enhancements Implemented
- **Automatic STDIN EOF Closing**: If no stdin is provided, `stdin` is cleanly closed immediately (`child.stdin.end()`), preventing `scanf` or `cin` from hanging forever.
- **Interactive STDIN Tab**: Users can now provide custom inputs directly in the terminal drawer under the **STDIN** tab.
- **Configurable Execution Timeout**: The default timeout is increased to **10.0 seconds** (up from 6.0s), and can be configured up to **30.0 seconds** via the UI clock selector or the `timeout` API parameter (in milliseconds).
- **Graceful Termination**: Processes that exceed the limit are terminated cleanly (`SIGTERM` followed by `SIGKILL`), reporting partial standard output generated prior to timeout.
- **Actionable Diagnostic Messages**: When a timeout occurs, clear guidance is provided to adjust the loop condition, increase the timeout, or supply input in the STDIN tab.

---

## 4. Compiler Flags & Warning Optimization (GCC / G++)

### Handling `warning: ignoring return value of ‘scanf’ declared with attribute ‘warn_unused_result’ [-Wunused-result]`
Standard C code in coursework and competitive coding frequently calls `scanf("%u", &n);` without checking the return value. In glibc and GCC, standard I/O functions (`scanf`, `fscanf`, `read`, `write`, `system`) are marked with `__attribute__((warn_unused_result))`. When compiling with `-Wall` and `-Wextra`, GCC emits warnings for uninspected return values.

To ensure seamless compilation without spurious warnings while preserving important compiler checks:
1. **Compilation Command**:
   ```bash
   gcc -O2 -Wall -Wextra -Wno-unused-result "${srcPath}" -lm -o "${binPath}"
   ```
   `-Wno-unused-result` suppresses the attribute warning on standard `scanf`/`getchar` calls while keeping strict `-Wall` and `-Wextra` diagnostics active for type errors, uninitialized variables, and logic issues.
2. **Warning Separation**:
   In the user interface, compiler warnings (when the binary succeeds with exit code `0`) are clearly labeled with an amber **Warnings** badge and separate tab, keeping them distinct from fatal runtime crashes (rose/red **Exit 1**).

---

## 5. Execution API Reference

### `POST /api/code/execute`

**Request Body:**
```json
{
  "code": "#include <stdio.h>\nint main() { int x; scanf(\"%d\", &x); printf(\"Value: %d\\n\", x); return 0; }",
  "language": "c",
  "stdin": "42\n",
  "timeout": 10000
}
```

**Parameters:**
- `code` *(string, required)*: The C, C++, or Python source code.
- `language` *(string)*: `"c"`, `"cpp"`, or `"python"`.
- `stdin` *(string, optional)*: Text to feed to standard input.
- `timeout` *(number, optional)*: Execution timeout in milliseconds (1000ms - 30000ms, default: 10000ms).

**Response Body:**
```json
{
  "stdout": "Value: 42",
  "stderr": "",
  "status": "success",
  "executionTime": "0.08s",
  "exitCode": 0,
  "timeoutLimit": "10.0s"
}
```

---

## 6. System Diagnostic & Environment Health API

### `GET /api/system/diagnostic-report`
Runs live sandbox probes across GCC 12.3, G++ 12.3, Python 3, STDIN piping, EOF handling, watchdog timeout interception, and sandbox filesystem read/write/cleanup.

**Response:**
```json
{
  "timestamp": "2026-09-30T06:55:00.000Z",
  "overallStatus": "healthy",
  "healthScore": 100,
  "checks": [
    {
      "id": "gcc",
      "name": "Native C Compiler (GCC 12.3+)",
      "category": "compiler",
      "status": "pass",
      "latencyMs": 24,
      "details": "Native GCC is accessible in PATH, compiles with -O2 and -Wno-unused-result, and executes with exit 0."
    }
  ],
  "environment": {
    "platform": "linux",
    "nodeVersion": "v20.x",
    "freeMemMb": 2048,
    "totalMemMb": 4096
  }
}
```

### `POST /api/system/diagnostic-fix`
Runs an automated self-healing routine:
1. Re-verifies compiler installation in PATH and triggers container package installer if missing.
2. Purges stale temporary execution binaries (`/tmp/jotting_*`, `/tmp/diag_*`).
3. Re-runs the full diagnostic test suite and returns the newly refreshed report.

---

## 7. Output Text Selection Policy (Toolbar Suppression)

When users select text inside terminal outputs, stdout/stderr streams, REPL consoles, or code runner blocks, the floating text formatting toolbar (`SelectionFloatingToolbar`) is strictly suppressed.

- **Implementation**: The selection listener verifies that the selection common ancestor is not inside an output or non-editable element (`[data-no-selection-toolbar="true"]`, `[data-terminal-output="true"]`, `.terminal-drawer`, `.terminal-output`, `.dockable-repl`, `.dataviz-output`, `.monaco-editor`, `pre`, `textarea`, `input`) and confirms that the selection target resides inside a `[contenteditable="true"]` document block before displaying formatting controls.

