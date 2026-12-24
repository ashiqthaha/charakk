# Manifest verification on historical practice requests

The server builds the immutable catalog once at startup. Blind actions, including
resume, and the existing keep and step-zero repeat checks now use one lazy Node
worker. Every admitted check gets its own SHA-256 of the complete manifest.
There is no success cache or coalescing. Manual chart access, tape validation,
notebook persistence and the chart-only inventory are unchanged.

The verifier queues up to 16 requests, at most four per login. Node's single
message channel preserves submission order. The worker opens the exact path
with O_NOFOLLOW and O_NONBLOCK, requires a regular file within the existing
12,000,000 byte bound and hashes in 256 KiB chunks. Device, inode, size and
nanosecond modification and change times must agree at submission, on the
descriptor before and after hashing, and on the path at completion. The
directory must still resolve to its canonical path. This assumes the same
operator-controlled local filesystem as the archive reader. No check locks
the filesystem against writes after the final observation.

A mismatch clears active drills and cancels outstanding work. Logout cancels
the scope. Login, current token, expiry and cursor checks precede state changes
after the wait. Notebook reads and revision checks happen after verification.
Queue overflow refuses the request without granting a read or changing the
drill. Worker failure closes this verification path until process restart.
The worker uses memory and CPU, and a slow disk can fill the queue. Small
path metadata checks, startup admission and individual tape reads still run
synchronously. Actual hardware, cache state and concurrent load affect results.

## Synthetic loopback measurement

On Node 24.22.3, use extracted chart-only runtime directories, baseline
6992ba0 first. The probe creates and removes 37,049 synthetic tape files in
a temporary directory. Allow about 200 MiB and 38,000 free inodes.

    node tests/history-manifest-benchmark.mjs "$BASELINE_RUNTIME" "$CANDIDATE_RUNTIME"

Four signed-in clients issue synchronized batches of draw, step zero and
step one. After three warm-up batches, each of three rounds runs 20 batches
(80 requests). Node monitorEventLoopDelay samples the server at 1 ms
resolution. Client latency includes HTTP and JSON parsing. The baseline
ran first. These are local measurements, without a provider or genuine data.

| Median of three rounds, ms | 6992ba0 | Worker |
|---|---:|---:|
| Event-loop p95 | 38.73 | 1.81 |
| Event-loop maximum | 70.91 | 8.45 |
| HTTP median | 28.37 | 26.08 |
| HTTP p95 | 48.76 | 47.71 |
| Total per 80 requests | 891.04 | 816.28 |

The synthetic manifest was 8,679,575 bytes including trailing JSON whitespace.
Each round measured a batch workload, separate from any isolated hash timing.
The principal improvement was lower event-loop delay. HTTP p95 overlapped
across runs. This is not a production throughput guarantee.
