# Find and Fix a Real-Time Deadline Miss on QNX 8.0

Created by Kato / 果糖. About 45 minutes. The recorded exercises only need a current browser. The hands-on QNX path uses Windows, Node.js 22, QNX SDP 8.0, and x86-64 QEMU. The included numbers are measured examples. Your repeat can vary.

## 1. Describe the deadline (3 minutes, browser)

**Goal and diagram.** Read `planned release → wake → work → reply`, then draw a deadline on that same axis. Average speed and the last acceptable completion answer different questions.

**Try.** Open the Developer Lab and choose **Open recorded QNX comparison**. The included 10 ms trial still shows an isolated miss with inheritance. Open the maximum-delay input and compare its wake with its deadline. If the badge says Simulation, load the recording before citing that number. **Check.** What can an average hide?

## 2. Build and boot QNX (5 minutes, SDK)

**Goal and diagram.** Follow `Windows Node → qcc + mkifs → QEMU → serial handshake`. Read the toolchain configuration in [Setup](../SETUP.md) and `native/scripts/build-qnx-lab.cmd`.

```powershell
node tools/start-live.mjs --sdp 'D:/path/qnx800' --qemu 'D:/path/qemu' --port 4197
```

Open `http://127.0.0.1:4197/api/status`. Expect `ready`, QNX `8.0.0`, and `x86pc`. If the port is in use, choose a free local port. If qcc reports a license or SDK error, check the deployed QNX configuration before retrying. **Check.** Which machine owns the sample timestamps?

## 3. Run a periodic sensor (5 minutes, SDK or recorded)

**Goal and diagram.** Connect an absolute release schedule to actual starts and finishes `release [planned] → start [observed] → finish [observed]`. Open `sdk/examples/periodic_sensor.c` and find the absolute sleep.

```powershell
node tools/run-sdk-examples.mjs --sdp 'D:/path/qnx800' --qemu 'D:/path/qemu' --out .local-build/codelab-guest
```

The image runs both load orders and writes `sensor-idle-a.json` and other captures. The first idle run observed 0/120 misses, while the second observed 1/120. Read the `events` field for input 1. If the directory already contains the samples, use a new path. **Check.** What happens to the next release if one job takes longer than the period?

## 4. Instrument your program (5 minutes, SDK or recorded)

**Goal and diagram.** Inspect `input ID → fixed RAM event buffer → JSON after the loop → importer`. Read `deadline_lens.h`, then use the tested build from the [SDK guide](instrumentation.md). In the browser select **Analyze Your App → Import 1 or 2 SDK JSON files** and choose two sensor captures.

The Work p99 and wake time have samples even though the periodic program has no IPC metric. The C++ `cpp-overflow.json` intentionally loses one marker. Import it and look for unknown outcomes. An IPC or missing-marker field displayed as a dash represents unavailable evidence. **Check.** Why does the library report a drop count instead of overwriting old entries?

## 5. Introduce a timing fault (4 minutes, SDK or recorded)

**Goal and diagram.** Compare `client p12 → server p10` while a `worker p11` competes for the CPU. Read `sdk/examples/ipc_control.c` or choose **Compare IPC service captures**.

In the built-in lab choose 12 ms CPU load and compare fixed priority with inheritance. The standalone program observed 36/36 versus 0/36 at a 10 ms deadline. Check the **IMPORTED DATA** badge for the external sample and **LIVE QNX** for a completed live run. On busy systems repeat the experiment instead of expecting identical values. **Check.** Which thread can block the lower-priority receiver?

## 6. Diagnose one input (4 minutes, browser)

**Goal and diagram.** Follow `Doctor observation → input ID → same input in Time Microscope`. In the sensor comparison, open the first cited input. The loaded run’s first added 12 ms CPU budget was input 8, and work p99 was 12.021 ms in that run.

Use zoom and step through both arms. The scheduled release is a reference, while a start or finish comes from the application. If a capture lacks IPC, use the work and wake lanes. **Check.** Which marker would you need before claiming a kernel scheduling event occurred?

## 7. Compare a fix (4 minutes, SDK or recorded)

**Goal and diagram.** Hold `target + workload + release schedule` constant while changing channel inheritance. Use the external IPC pair and examine both the matched comparison and the historical retained wake case in the lab.

The external capture measured IPC p99 of 13.112→0.343 ms at n=36, so that p99 is the sample maximum. A separate legacy relay measured 12.422→0.260 ms while both inputs still missed their deadlines. If the app reports incompatible conditions, verify IDs, clocks, declared workload, deadline and environment. **Check.** Why can IPC improve while the deadline still fails?

## 8. Turn timing into a regression check (5 minutes, Node.js)

**Goal and diagram.** Use `baseline + same-condition candidate + policy → exit code and JUnit`. Analyze the guest exports with the following commands.

```powershell
node tools/analyze-sdk-examples.mjs .local-build/codelab-guest .local-build/codelab-analysis
node tools/cli.mjs gate .local-build/codelab-analysis/sdk-baseline.json .local-build/codelab-analysis/sdk-candidate.json --policy .local-build/codelab-analysis/sdk-periodic-policy.json --format junit
node tools/cli.mjs capsule-open .local-build/codelab-analysis/sdk-sensor-pair-capsule.json --format html
```

The shipped same-condition check found a timing-cap violation and returned 2. Comparing different CPU budgets returns 3 (incompatible). An incomplete but compatible run returns 4. If the Capsule hash fails, restore the exact input bytes. **Check.** How does opening a Capsule differ from conducting a new measurement?

## 9. Recover a dedicated child (4 minutes, SDK or recorded)

**Goal and diagram.** Observe `stall → timeout → detection → child exit → replacement → reconnect → reply`. In Recovery Lab, run the QNX probe or open the recorded evidence. The implementation is `qnx-draft/recovery_lab.c`.

Read the durations from the active capture. The RC2 sequence verifies a pulse, a `TimerTimeout` event and the first reply from a new child. If the guest is busy, finish the current experiment or wait for a round to end. **Check.** Which two events define timeout-to-recovery?

## 10. Apply it to your own task (6 minutes, SDK or recorded)

**Goal and diagram.** Follow `own code → deadline violation → evidence → decision`. Pick a task with a specific deadline. Integrate the tested C header/library, match the clock and input IDs, configure your target label, and make a first capture without load. Then change one controlled condition and save both raw files and a report.

Separate deliberately changed settings from comparable regression runs. The included robot/conveyor scene can animate the selected measurements as teaching material. For physical targets, repeat on that hardware. If a trace is close to the event capacity, shorten the duration or increase preallocated storage. **Check.** What would a colleague need to reproduce the run on a different machine?
