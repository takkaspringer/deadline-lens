# Live API and evidence

Exchange JSON over the Windows service at `127.0.0.1`. The service accepts the loopback host header and same-origin requests. Only one guest operation runs at a time.

| Route | Meaning |
|---|---|
| `GET /api/status` | Guest handshake, ready/busy/playing state and failure information |
| `POST /api/compare` | Submit `settings` (`periodUs`, `deadlineUs`, `loadUs`, `high`, `count`, `order`) and optional matched `events` and `match`. Returns an operation ID. |
| `GET /api/result?operation=<id>` | Complete transcript or `null`. A prior comparison cannot satisfy a new operation ID. |
| `GET /api/compare.csv` | The completed raw comparison’s CSV |
| `POST /api/compare/cancel` | Stop the active operation by ID and restart the isolated guest |
| `POST /api/reconnect` | Retry guest boot after disconnection |
| `POST /api/recovery` | Run the bounded, separate Recovery Lab process and collect its five transitions |
| `POST /api/game/start`, `/hit`, `/stop` | Native scoring lifecycle. Match and input IDs protect retries and preserve identity. |

The QNX guest returns `run`, `sample`, `done` on the serial bridge. `RACE3` adds independent deadline and course duration parameters. Legacy commands remain supported. The application identifies each replay sample by the host input ID and validates the guest echo of sequence, player, release and deadline. Measured CPU load is bounded at 20 ms per sample and 250 ms wall time per burst. The generated probe count is capped at 240 per arm, and explicit replays at 512 inputs over at most 60 seconds. Timed-out or cancelled runs do not publish a completed result.

`deadline-lens/qnx-race/v1` stores the original experiment ID, input IDs and payloads, input SHA-256, configuration, arm order, UTC run bounds, guest build, match configuration and raw per-arm samples. Pre-r3 evidence has a legacy envelope. Decimal formatting happens after analysis. Both guest arms use separate monotonic origins. Measured wake, client send and client return stamps come from the application. The server timestamp is taken immediately after `MsgReceive`; the low-priority workload endpoint precedes `MsgReply`. The timeline labels bounded intervals as inferred. The raw deadline decision uses nanosecond precision. Independently truncated microsecond fields can differ by one microsecond and can make an overrun appear at the same displayed microsecond as its deadline. The analysis preserves the measured IPC duration and the guest outcome. Replay arrival and kernel scheduler events remain unavailable.

The historical `release-live.json` was checked against the native adapter. `release-browser-live.json` contains the timestamped two-input residual-wake case. `relay-replay.json` is a separate legacy record with incomplete comparison metadata. Live captures are marked `LIVE QNX` in the current browser session. Files use `RECORDED QNX`, and the capsule keeps the original UTF-8 transcript verbatim. See the [QNX message passing reference](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.getting_started/topic/s1_msg.html).
