# Where QNX runs in Deadline Lens

| Technology | Verified role | Source and entry point | Evidence or view |
|---|---|---|---|
| `ChannelCreate`, `ConnectAttach`, `MsgSend`, `MsgReceive`, `MsgReply` | Native IPC, fixed priority versus channel inheritance | `native/guest/deadline_lens.c` `open_lab`, `sample`, `low_worker`; `sdk/examples/ipc_control.c` `main`, `serve_control` | One-Click Diagnosis, imported IPC example, Time Microscope |
| FIFO / RR | Main and external test workloads use FIFO; the independent RC1 smoke probe exercises RR as well | `native/guest/deadline_lens.c` `worker`; `native/samples/rt_probe.c` | Guest serial smoke results and native A/B metadata |
| `CLOCK_MONOTONIC` | Guest-relative application timestamps, planned deadlines and receive/reply intervals | `sdk/deadline_lens.c` `dl_now_ns`; `native/guest/deadline_lens.c` `now`; `qnx-draft/recovery_lab.c` `monotonic_us` | Imported SDK JSON, Time Microscope and Recovery Lab |
| `TimerTimeout`, pulses and private child lifecycle | Bound IPC wait, verify pulse delivery, terminate a dedicated child, recreate connection and resume | `qnx-draft/recovery_lab.c` `request`, `child_main`, `start_child`, `cleanup` | Recovery Lab and measured repeated transitions |
| `ClockCycles`, `TraceEvent` capability query | Boot-time cycle and instrumented-kernel capability checks | `native/guest/deadline_lens.c` `main` | Local `/api/status` handshake. Timeline markers are from application events. |

Run `node tools/start-live.mjs` with your SDK/QEMU paths for the live workflow. Run `node tools/run-sdk-examples.mjs` with the same paths for the standalone measurements. This workflow complements [QNX System Profiler and tracelogger](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.sat/topic/introduction_Components.html).
