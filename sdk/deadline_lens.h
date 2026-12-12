#ifndef DEADLINE_LENS_SDK_H
#define DEADLINE_LENS_SDK_H

#include <stddef.h>
#include <stdint.h>
#include <stdio.h>

#ifdef __cplusplus
extern "C" {
#endif

#define DL_SDK_VERSION "1.0.0"
#define DL_MAX_EVENTS 16000u

typedef enum {
    DL_RELEASE, DL_DEADLINE, DL_START, DL_FINISH, DL_SEND, DL_RECEIVE,
    DL_REPLY, DL_TIMEOUT, DL_ERROR, DL_MARKER, DL_WORK_BEGIN, DL_WORK_END
} dl_kind;

typedef struct {
    uint64_t at_ns;
    uint32_t input;
    int32_t detail;
    dl_kind kind;
} dl_event;

typedef struct {
    dl_event *events;
    size_t capacity, used;
    uint64_t dropped, origin_ns, finished_ns;
    int closed;
} dl_session;

typedef struct {
    const char *experiment, *task, *workload, *target, *policy, *profile, *factor;
    uint32_t inputs, period_us, deadline_us, load_us, timeout_us;
    int priority_low, priority_mid, priority_high, inherit;
} dl_metadata;

/* Zero indicates a failed clock read. All scheduling timestamps are absolute CLOCK_MONOTONIC nanoseconds. */
uint64_t dl_now_ns(void);
/* One writer per session. The caller owns and preallocates the event buffer. */
int dl_init(dl_session *session, dl_event *buffer, size_t capacity);
int dl_begin(dl_session *session, uint32_t input, uint64_t release_ns, uint64_t deadline_ns);
int dl_mark_at(dl_session *session, uint32_t input, dl_kind kind, uint64_t at_ns, int32_t detail);
int dl_mark(dl_session *session, uint32_t input, dl_kind kind, int32_t detail);
int dl_end(dl_session *session);
/* Export once recording has stopped. Stdout and regular files are both supported. */
int dl_export(FILE *file, const dl_session *session, const dl_metadata *metadata);

#ifdef __cplusplus
}
#endif
#endif
