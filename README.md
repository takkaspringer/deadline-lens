# Deadline Lens — Real-Time Sports Lab

**Award Edition · 0.3.0-rc.2**  
Created by Kato / 果糖 · QNX Global Hackathon 2026 · Developer Tooling & Host Tools

**Fast is not enough. Every deadline matters.** Reproduce timing failures on QNX, inspect the cause, and catch regressions before release. Replay identical inputs through a fixed-priority and a priority-inheriting channel. Then instrument your own C or C++ program with the small, independent Deadline Lens SDK and carry its evidence into the next build.

[Browser demo](https://takkaspringer.github.io/deadline-lens/) · [English Codelab](https://takkaspringer.github.io/deadline-lens/docs/codelab-en.html) · [日本語Codelab](https://takkaspringer.github.io/deadline-lens/docs/codelab-ja.html) · [YouTube demo](https://youtu.be/jLJreM3HHSQ)

[Screenshot](captures/rc2-sdk-comparison.png) · [Demo video](submission/VIDEO-RC.md) · [QNX source map](docs/qnx-technologies.md) · [Measurements](evidence/rc2/README.md) · [SDK](docs/instrumentation.md) · [English Codelab](docs/codelab-en.html) · [License](LICENSE)

The separate native IPC sample measured 36 to 0 deadline misses with inheritance in QNX 8.0.0 on QEMU. The independent periodic sensor measured 0 to 15 misses when CPU work was added. These measurements describe a single-vCPU VM. Kernel traces and physical-target timings remain unverified.

## Run it

- **Live on Windows.** Install licensed QNX SDP 8.0 and obtain QEMU for Windows separately. This release was tested with Node.js 22.23.4, GCC 12.2.0, QEMU 10.2.0 TCG, one x86-64 vCPU, 256 MiB and no guest network. From this directory run `node tools/start-live.mjs --sdp <qnx800-directory> --qemu <qemu-directory>`. Point `--qemu` to the folder containing `qemu-system-x86_64.exe` and `share`. Use `--configuration <directory>` if the deployed QNX license is stored outside its default location. Open `http://127.0.0.1:4197/`. `--port` selects another local port. `Ctrl+C` closes the host service and its guest.
- **Static or offline.** Open `public-demo/Open-Offline-Demo.html` from the static archive. For a hosted static demo, serve that archive's `index.html` and its sibling files. Choose **Open recorded QNX comparison** for a measured run. Simulation presets and browser scores have separate labels. The static edition needs a modern browser and the packaged files.
- **Tests.** Run `node --test tests/*.test.mjs native/tests/core.test.mjs`. `node ci/verify-examples.mjs` checks local gate and CI fixtures. The [Codelab](docs/codelab-en.html) includes native diagnostics, recovery and CI commands.

## Experience

- **Start Judge Demo** plays a 78-second tour and starts a small real A/B run when the guest is ready. The static tour uses a saved run when available.
- **Open Developer Lab** opens One-Click Diagnosis. Choose controlled CPU contention or the idle control, select the sample size, and run both channel policies. Deadline Doctor cites possible causes, and Time Microscope aligns the same input across both arms. Save an inherited baseline, compare later builds using the quality CLI, or share the raw transcript and regenerated analysis in an Experiment Capsule.
- **Analyze Your App** opens independent QNX sensor and IPC examples or imports your application JSON. Build both samples, reproduce the data and follow the file contract in the [Instrumentation SDK guide](docs/instrumentation.md). The [ten-lesson Codelab](docs/codelab-en.md) links those steps to CI and the dedicated-server recovery probe.
- **Play Sports Arena** launches QNX scoring in the live edition. A and L or the touch pads operate the 30/60-second solo, relay and unranked practice. Exhibition mode returns to ready automatically. Timing measured in the QNX guest and player input accuracy remain separate; offline scores use browser scoring.

## Timing and reproducibility

The Windows service builds a dedicated QNX IFS and handles local UI, IPC transport, archival output and analysis. The guest runs the FIFO workload, timestamping, native `MsgSend`, `MsgReceive` and `MsgReply`, and scoring. The instrumented image boots in QEMU. The Time Microscope consumes application timestamps, with inferred intervals labeled; kernel event capture is pending. The educational robot and conveyor visualize the selected timing without equipment control. These VM results describe this configuration. See [test results](TEST_RESULTS.md), [API mapping](docs/live-api.md), and [AI use](AI_USAGE.md).
