# Deadline Lens Instrumentation SDK 1.0.0

Deadline Lens provides this small C library for user programs. Build it with your licensed QNX SDP. The library uses standard C interfaces and the QNX monotonic clock available to the application. The independent examples were compiled with GCC 12.2.0 for QNX 8.0.0 x86-64 and run in QEMU.

## Start with real captures

Click **Analyze Your App → Compare sensor captures** or **Compare IPC service captures**. The demo has recorded QNX data and works offline. For your own capture, select a single SDK JSON, a paired `{ "a": …, "b": … }` JSON, or two JSON files in **Analyze Your App**. Select the desired A/B order in the file picker. The existing Developer Lab JSON import opens previous QNX captures and Experiment Capsules as well. JSON is the input format for this SDK version. The CLI exports CSV for analysis elsewhere.

## Build and run the examples

From the project root on Windows, run the command below with paths to your own installations. It produces a standalone test image, compiles the C library and independent examples, runs them without a guest network, and preserves the JSON emitted over serial. The output directory must be new if it already contains these captures. The test harness exits the guest when it receives the completion marker.

```powershell
node tools/run-sdk-examples.mjs --sdp 'D:/path/qnx800' --qemu 'D:/path/qemu' --out .local-build/sdk-example
node tools/analyze-sdk-examples.mjs .local-build/sdk-example .local-build/sdk-analysis
```

The build compiles `sdk/deadline_lens.c` and archives the object with `ntox86_64-ar`. The three test programs are `sdk/examples/periodic_sensor.c`, `sdk/examples/ipc_control.c`, and `sdk/examples/cpp_check.cc`. The C++ probe compiles as C++17 and links the C static library. For your own application, include `deadline_lens.h`, compile `deadline_lens.c` as C and link its object or static library. A C++ application can use the same header and C ABI.

```cmd
qcc -Vgcc_ntox86_64 -std=c11 -I sdk -c sdk\deadline_lens.c -o deadline_lens_sdk.o
ntox86_64-ar rcs libdeadline_lens.a deadline_lens_sdk.o
qcc -Vgcc_ntox86_64 -std=c11 -I sdk sdk\examples\periodic_sensor.c libdeadline_lens.a -o periodic_sensor
```

On the documented QEMU target with permission to use FIFO, the example commands are `periodic_sensor idle sensor-idle qemu-tcg-pc-1vcpu-256m` and `periodic_sensor loaded sensor-load qemu-tcg-pc-1vcpu-256m`. The host runner executes both orders. Set the target label to reflect your environment when adapting the program.

## Instrument a task

| API | Contract |
|---|---|
| `dl_init` | Start a single-writer task session with caller storage, from 1 to 16,000 events. Allocate static or durable heap storage before starting the measured loop. |
| `dl_now_ns` | Return absolute `CLOCK_MONOTONIC` nanoseconds, or zero on clock failure. |
| `dl_begin` | Register a numeric input ID, planned release and absolute deadline. Repeat for each input. Inputs start at 1 and are contiguous in the declared capture. |
| `dl_mark` / `dl_mark_at` | Record `DL_START`, `DL_FINISH`, `DL_SEND`, `DL_RECEIVE`, `DL_REPLY`, `DL_TIMEOUT`, `DL_ERROR`, `DL_MARKER`, `DL_WORK_BEGIN` or `DL_WORK_END`. Use real observations and only reuse timestamps from the same monotonic clock. |
| `dl_end` / `dl_export` | End measurement, then write one JSON object to a `FILE *` stream. Fill `dl_metadata` with task, workload, policy, target, priorities, expected inputs and treatment. |

Functions that return an `int` return `0` or an error number. Malformed input returns `EINVAL`. Once the buffer fills, markers return `ENOSPC` and increment a saturating loss count. Handle this in application code without making the measured path wait. Export after the loop. Sources that use multiple threads should give each writer its own buffer or have one writer record observed timestamps returned by IPC, as the supplied sample does. Concurrent writes to one buffer require caller synchronization.

## File contract

`deadline-lens/instrumentation/v1` records `CLOCK_MONOTONIC` with nanoseconds relative to the local session origin. Event tuples are `[input, kind, atNs, detail]`. There are up to 4,096 inputs and 16,000 events. A scheduled release and deadline are planned markers. Measured events share the guest clock; arrows and durations inferred from endpoints do not represent a scheduler trace. The importer validates identifiers, times, duplicate markers, loss counters and the experiment declaration. It preserves the raw nanoseconds and computes deadline outcomes from those values before displaying microseconds. Missing outcomes stay unknown. The source badge is **IMPORTED DATA** and the environment label is operator-supplied.

Use a workload ID that represents the exact workload and input recipe. The tool compares IDs, release offsets, per-input deadlines, task, capture profile, environment, SDK version and declared conditions. For a treatment comparison `cpu-load` permits the CPU budget to vary, and `inheritance` compares fixed to inherited priority. A regression gate requires the same treatment and configuration in both runs. Timestamps from unrelated clocks, sensor values, and executable contents cannot be authenticated from a capture. The Capsule integrity check only verifies the preserved bytes and regenerated analysis.

See [QNX ClockCycles and clock services](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.sys_arch/topic/kernel_CLOCKANDTIMER.html) and [QNX toolchain resources](https://qnx.devpost.com/resources).
