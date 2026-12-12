# Deadline Lens — Real-Time Sports Lab

**Created by Kato / 果糖**  
Category: Developer Tooling & Host Tools

**Elevator pitch.** Deadline Lens helps developers reproduce, inspect, diagnose, compare, and prevent real-time timing regressions using QNX.

## Inspiration

Fast is not enough. Every deadline matters. A scheduler can look healthy in an average-latency chart while one waiting thread misses every deadline. I wanted a tool that explains each miss and gives a developer enough evidence to reproduce it and protect against its return.

## What it does

Start a native experiment on QNX 8.0 with one click. Deadline Lens replays identical inputs with fixed priority and priority inheritance. Deadline Doctor links suspected causes to individual input IDs. Time Microscope shows when the client wakes, sends a message and receives its reply, alongside the server’s work and the deadline. Export the raw transcript, CSV, bilingual report or SHA-256-verified Experiment Capsule. Save a baseline and attach the quality gate to CI.

Analyze Your App brings the same workflow to another QNX program. The Deadline Lens Instrumentation SDK is a small C library with C++ linkage. It records monotonic timestamps in a bounded buffer and exports JSON after the experiment. Two independently built programs demonstrate the workflow: a periodic sensor and a native IPC service. Import their logs, inspect a missed input, compare conditions, then use the same evidence for a regression decision.

Sports Arena makes the timing tangible with QNX-scored handoffs. Robot and conveyor lessons replay timing as educational illustrations. The static demo also opens recorded evidence without an SDK.

## How it uses QNX

A Windows Node.js controller builds the guest with QNX SDP 8.0 and runs it in QEMU. The guest runs the FIFO priorities, applies `_NTO_CHF_FIXED_PRIORITY` only to the fixed arm, and records timestamps with its monotonic clock. It uses `ChannelCreate`, `ConnectAttach`, `MsgSend`, `MsgReceive`, `MsgReply` and `TimerTimeout`. Recovery Lab sends a pulse to a dedicated child process, observes a bounded timeout and measures the first healthy reply after the child server is replaced.

## Results and limits

On QNX 8.0.0 in single-vCPU QEMU, the earlier built-in runs with a 10 ms deadline and 12 ms of CPU contention measured 120→1 misses in both run orders, and IPC p99 fell from 12.646 to 0.401 ms and from 12.470 to 0.351 ms. The remaining misses began after the client had already woken late. RC2's separate periodic sensor had 0 and 1 misses without load and 15 and 16 with load across two orderings, out of 120 scheduled inputs in each run. The independent IPC service recorded 36→0 misses, with the IPC sample maximum falling from 13.112 to 0.343 ms. The strict gate detected a deadline miss when comparing two same-condition idle sensor captures. The recovery probe measured a median of 19.239 ms across five repeats. These results describe the tested VM, and the timeline shows application events.

## What we built and learned

The C and C++ instrumentation examples share a versioned file format. Export runs after the timed section. Missing events stay visible, and the gate distinguishes bad input, incompatible conditions, insufficient data and regression. The ten-lesson Codelab moves from a first periodic task to native IPC, recovery and applying the SDK to another app. Generative AI assisted the development, tests and documentation. Runtime diagnosis uses explicit rules and recorded measurements.

## What’s next

Run the same reproducible capsule workflow on a physical QNX target and correlate application timestamps with a bounded kernel capture. The M5StickC PLUS2 input accessory has a board-target build and can be tested independently of the Windows/QNX workflow.
