# Deadline Lens Award Edition · 0.3.0-rc.2 verification

## A. QNX guest measurements

Windows, QNX SDP and QNX guest 8.0.0 x86-64, qcc/GCC 12.2.0, QEMU 10.2.0 TCG, one vCPU, 256 MiB and no guest network. ISO timestamps, target identity, run order and options accompany the measurement kit's raw files. Statistics use nearest rank for p50/p95/p99 and explicitly exclude unavailable observations. Repetitions quantify variation on this VM.

| Trial | Outcome | Data |
| --- | --- | --- |
| Periodic sensor, 120 inputs per arm | No load 0/120 misses, then 15/120 at 12 ms load. Reversed order 16/120 with load, then 1/120 idle. Work p99 first pair 0.022→12.021 ms. | `sdk-verified/sensor-*.json` |
| Independent IPC, 36 matched inputs per arm | Fixed 36/36 → inheritance 0/36. IPC p99 13.112→0.343 ms. At n=36, p99 is the sample maximum. | `sdk-verified/ipc-*.json` |
| SDK C++ check | QNX linked and executed C API calls from C++; overflow returned ENOSPC, recorded one dropped marker and retained the first three records. | `sdk-verified/cpp-overflow.json` |
| Overhead, off/on/on/off, 512 samples each | p50 off 7.367/7.548 µs, on 7.811/9.290 µs. p99 off 9.524/9.152 µs, on 11.597/13.018 µs. Zero misses at the 100 µs threshold. Each enabled run recorded 1,024 markers without drops in a 24,576-byte event reservation. About 25.7 KB JSON after timing. | `sdk-verified/sdk-overhead-summary.json` |
| Recovery Lab, dedicated child | Fault, timeout, detection, child exit, replacement, reconnect and first reply. Five trials gave min/median/max 17.866 / 19.239 / 30.628 ms and zero failures. | `rc2-live/recovery-repeats.json` |
| 30-second relay and Replay My Race | Native QNX scored both player inputs. The fixed and inheriting replay retained the original IDs and input schedule and produced independent deadline/IPC metrics. | `rc2-live/race-replay.json` |

The benchmark times a common computation with an enabled or disabled two-marker path. The exporter runs outside the timed segment. The resulting differences include scheduling variation in the virtualized environment. The timeline uses application markers; kernel events are outside the verified data.

The earlier RC1 reports and raw logs are preserved. In its 10 ms deadline / 12 ms competition trials there were 120→1 misses with either execution order. IPC p99 12.646→0.401 ms fixed first and 12.470→0.351 ms inheritance first. Both no-load arms had zero misses. The two residual inherited misses had already missed the deadline upon waking. The separate recorded relay had two misses in both arms with IPC p99 12.422→0.260 ms. RC2's independent samples use different programs and provide an additional application of the workflow.

The extracted source rebuilt and ran both independent samples on the same Windows host. That repeat measured 0→15 and 15→0 misses in the sensor trial orders, 36→0 for the IPC pair, and a passing same-condition idle gate. A second dedicated recovery series gave min/median/max 16.724 / 17.974 / 23.137 ms. These new captures are under `release-restore/` in the Measurement Kit.

### Built-in lab repeated from the restored source

| Order and workload | Deadline misses, fixed → inheritance | IPC p99, fixed → inheritance |
| --- | --- | --- |
| Fixed first, 12 ms contention | 120/120 → 1/120 | 12.726 → 0.415 ms |
| Inheritance first, 12 ms contention | 120/120 → 0/120 | 12.495 → 0.347 ms |
| No added load | 1/120 → 0/120 | 0.301 → 0.288 ms |

In this repeat, the gate compared the two inherited arms and passed the declared budget. Its direction is chronological: it compares the fixed-first run with the inheritance-first run. The archived RC1 and independent sensor tests demonstrate retained failures with their recorded conditions. The six heatmap trials were remeasured and the post-cancel guest accepted a new three-sample A/B trial. New files are under `restored-native/` in the Measurement Kit.

## B. Windows host verification

- 47/47 Node tests, including the existing 42, plus five instrumentation tests. Repeat with `node --test tests/*.test.mjs native/tests/core.test.mjs`.
- Live serial handshake, native scoring, native A/B, cancel/reconnect and separate launcher instances. Host spool and sample import checks cover duplicate IDs, wrong units, buffer drops and untrusted file provenance.
- The sensor's same-condition gate detected a deadline miss and returned 2. Same bytes and a passing policy returned 0; different workloads returned 3; incomplete comparable data returned 4. The bundled local CI example exercised 0, 2 and 3. The live gate applies its sample and environment checks before giving a decision.
- SDK captures produced analyses, CSV, English/Japanese HTML, a verifiable Capsule and a gate report. Capsule hashes detect changes to included data, with no assurance about the trustworthiness of the capture producer.
- Public archives are built from explicit lists. Zip restoration checks names and SHA-256 of every file. The author should review the carried-forward MIT license before release.

## C. Browser verification

Windows Chromium automation from both the worktree and extracted ZIPs, and manual Edge review. The test driver exercised live QNX comparison, Doctor, Time Microscope, baseline, gate, Recovery and native Arena. Static checks ran at 1920×1080, 1280×720, 1366×768, 390×844 and 844×390. Verified recorded evidence, robot/conveyor navigation, SDK input, the Arena, bilingual labels, ten chapters in both Codelabs, and the judge tour controls. Screenshots and the four-page A4 export are included. Manual screenshot inspection covered the landing page, SDK, A/B, timeline, Arena and mobile Japanese controls. The demonstration video played in the restored review page with two available language tracks and passed all-frame FFmpeg decoding.

## D. Simulation

Educational presets for concentrated input and network/IPC failure are labeled as simulations. Browser scoring and its rankings use their own source labels. The six archived native Heatmap conditions retain their experimental provenance. Empty cells remain unmeasured.

## E. Physical hardware

M5StickC PLUS2 firmware is the existing successful board-target build. The case includes owner-only backup and restoration steps. Device behavior, BLE interaction and physical-target QNX timing await hardware testing. Application source, sample measurements, browser artifacts and submission drafts remain local.
