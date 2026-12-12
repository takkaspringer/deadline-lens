# RC2 product and judging review

Developer Tooling & Host Tools is the category. In the second judging stage, Technological Implementation, Design, Potential Impact, and Innovation & AI Creativity are equally weighted. Best Codelab / Tutorial requires a tutorial authored during the submission period about a QNX 8.0 task and a URL in the designated field. Best use of QNX-specific Technologies rewards meaningful native capabilities, including message passing and real-time services. One project may receive up to one Overall prize, one Bonus prize and Community Choice. The deadline is December 15 at 14:00 EST, which is December 16 at 04:00 JST. [Official rules](https://qnx.devpost.com/rules)

| Perspective | Strength and supporting evidence | Remaining practical limit |
|---|---|---|
| QNX engineer | Two guest-built independent applications and the main lab show reproducible clocks, IPC treatment, and dedicated-process recovery. | A single-vCPU TCG guest includes host scheduling variation. The displayed events are application observations. |
| Embedded developer | The C/C++ SDK can be integrated with fixed storage, and exported traces work in CI and Capsule verification. | The drop counter protects interpretation. There is no general vendor CSV import or cross-process clock synchronizer. |
| Designer and judge | The landing page separates diagnosis, own-app import, teaching and game. The A/B cards state the observed outcomes. | Device screenshots and playback must be labeled by the scope actually checked. |
| Educator | Ten lessons pair native commands with a browser-only alternative and questions about causality. | Sensor and robot scenes represent instructional workloads. Their timing does not certify an industrial system. |
| Potential adopter | Carry a real change through a data file, diagnosis, report and a release gate. | Live reproduction requires a deployed QNX SDP license and a Windows QEMU installation. Independent developer adoption has yet to be evaluated. |

QNX System Profiler and `tracelogger` answer kernel-level questions. Deadline Lens packages controlled application experiments and turns per-input outcomes into comparable evidence, readable reports and a CI decision. The two are complementary. The product uses deterministic diagnostics. Generative AI assisted development, editing, and test preparation.

QNX’s earlier related-event reporting on QNXtainer and RPM illustrated developer isolation and remote process visibility. The lesson used here is to show the task a developer can finish sooner and provide a real target output. No placement prediction follows from those examples. [QNX cuHacking 6 recap](https://qnx.software/en/blog/2026/qnx-at-cuhacking-6) · [QNX developer resources](https://qnx.devpost.com/resources) · [QNX System Analysis Toolkit](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.sat/topic/introduction_Components.html)
