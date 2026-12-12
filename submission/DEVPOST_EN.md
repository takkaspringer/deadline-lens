# Deadline Lens — Real-Time Sports Lab

**Created by Kato / 果糖**  
Category: Developer Tooling & Host Tools

**Elevator pitch.** Deadline Lens helps QNX engineers reproduce timing failures, inspect their causes, compare fixes and detect performance regressions. Try the recorded browser demo or build the native lab and instrument your own C/C++ app.

## Inspiration

Fast is not enough. Every deadline matters. A scheduler can look healthy in an average-latency chart while one waiting thread misses every deadline. I wanted a tool that explains each miss and gives a developer enough evidence to reproduce it and protect against its return.

## What it does

Start a native experiment on QNX 8.0 with one click. Deadline Lens replays identical inputs with fixed priority and priority inheritance. Deadline Doctor links suspected causes to individual input IDs. Time Microscope shows when the client wakes, sends a message and receives its reply, alongside the server’s work and the deadline. Export the raw transcript, CSV, bilingual report or SHA-256-verified Experiment Capsule. Save a baseline and attach the quality gate to CI.

Analyze Your App brings the same workflow to another QNX program. The Deadline Lens Instrumentation SDK is a small C library with C++ linkage. It records monotonic timestamps in a bounded buffer and exports JSON after the experiment. Two independently built programs demonstrate the workflow: a periodic sensor and a native IPC service. Import their logs, inspect a missed input, compare conditions, then use the same evidence for a regression decision.

Sports Arena makes the timing tangible with QNX-scored handoffs. Robot and conveyor lessons replay timing as educational illustrations. The static demo also opens recorded evidence without an SDK.

## How it uses QNX

A Windows Node.js controller builds the guest with QNX SDP 8.0 and runs it in QEMU. The guest runs the FIFO priorities, applies `_NTO_CHF_FIXED_PRIORITY` only to the fixed arm, and records timestamps with its monotonic clock. It uses `ChannelCreate`, `ConnectAttach`, `MsgSend`, `MsgReceive`, `MsgReply` and `TimerTimeout`. Recovery Lab sends a pulse to a dedicated child process, observes a bounded timeout and measures the first healthy reply after the child server is replaced.

## Results and limits

On QNX 8.0.0 in single-vCPU QEMU, our independent periodic sensor went from 0/120 to 15/120 deadline misses after adding a 12 ms CPU workload. Work p99 rose from 0.022 to 12.021 ms. The separate native IPC service went from 36/36 to 0/36 misses with priority inheritance. IPC p99 fell from 13.112 to 0.343 ms, and with 36 samples that statistic is the observed maximum.

The restored live lab repeated the 10 ms deadline and 12 ms contention experiment. With fixed priority first, its fixed and inheriting arms recorded 120/120 and 1/120 misses and IPC p99 of 12.726 and 0.415 ms. In the reverse order, the same policies recorded 120/120 and 0/120 misses and IPC p99 of 12.495 and 0.347 ms. A fixed-priority miss remained in the idle control after a late wake. A separate strict gate correctly failed two like-for-like sensor captures when one missed its deadline, retaining exit code 2. The dedicated child recovered in all five trials, with a median of 19.239 ms. The [raw evidence](https://github.com/takkaspringer/deadline-lens/blob/9870286af3f8e53e412415c005b3a90fb9894fa6/evidence/rc2/README.md) includes these runs and separate SDK overhead samples.

The reported timings apply to the tested VM. The timeline uses application events. Kernel trace capture, physical QNX timing and the optional M5StickC PLUS2 hardware remain unverified.

## What we built and learned

The C and C++ instrumentation examples share a versioned file format. Export runs after the timed section. Missing events stay visible, and the gate distinguishes bad input, incompatible conditions, insufficient data and regression. The ten-lesson Codelab moves from a first periodic task to native IPC, recovery and applying the SDK to another app. Deadline Lens complements QNX analysis tools with repeatable experiments, training and regression checks. Generative AI assisted the development, tests and documentation. Runtime diagnosis uses explicit rules and recorded measurements.

Inspect [native IPC and channel policies](https://github.com/takkaspringer/deadline-lens/blob/9870286af3f8e53e412415c005b3a90fb9894fa6/native/guest/deadline_lens.c#L283), [standalone IPC service](https://github.com/takkaspringer/deadline-lens/blob/9870286af3f8e53e412415c005b3a90fb9894fa6/sdk/examples/ipc_control.c#L34), [monotonic SDK clock](https://github.com/takkaspringer/deadline-lens/blob/9870286af3f8e53e412415c005b3a90fb9894fa6/sdk/deadline_lens.c#L13) and [recovery requests](https://github.com/takkaspringer/deadline-lens/blob/9870286af3f8e53e412415c005b3a90fb9894fa6/qnx-draft/recovery_lab.c#L97).

**Built with.** QNX SDP 8.0, QEMU, C, C++, Node.js, JavaScript, HTML, and CSS.

## What’s next

Run the same reproducible capsule workflow on a physical QNX target and correlate application timestamps with a bounded kernel capture. The M5StickC PLUS2 input accessory has a board-target build and can be tested independently of the Windows/QNX workflow.

[Source repository](https://github.com/takkaspringer/deadline-lens) · [Browser demo](https://takkaspringer.github.io/deadline-lens/) · [Video](https://youtu.be/jLJreM3HHSQ) · [English Codelab](https://takkaspringer.github.io/deadline-lens/docs/codelab-en.html) · [日本語Codelab](https://takkaspringer.github.io/deadline-lens/docs/codelab-ja.html)
