#define _POSIX_C_SOURCE 200809L
#include "deadline_lens.h"
#include <errno.h>
#include <inttypes.h>
#include <sys/utsname.h>
#include <time.h>

static const char *const kinds[] = {
    "release", "deadline", "start", "finish", "send", "receive", "reply",
    "timeout", "error", "marker", "work-begin", "work-end"
};

uint64_t dl_now_ns(void)
{
    struct timespec now;
    if (clock_gettime(CLOCK_MONOTONIC, &now) == -1) return 0;
    return (uint64_t)now.tv_sec * UINT64_C(1000000000) + (uint64_t)now.tv_nsec;
}

int dl_init(dl_session *s, dl_event *buffer, size_t capacity)
{
    if (!s || !buffer || !capacity || capacity > DL_MAX_EVENTS) return EINVAL;
    const uint64_t origin = dl_now_ns();
    if (!origin) return EIO;
    *s = (dl_session){ .events = buffer, .capacity = capacity, .origin_ns = origin };
    return 0;
}

int dl_mark_at(dl_session *s, uint32_t input, dl_kind kind, uint64_t at_ns, int32_t detail)
{
    if (!s || !s->origin_ns || s->closed || !input || (unsigned)kind >= sizeof kinds / sizeof *kinds ||
        at_ns < s->origin_ns) return EINVAL;
    if (s->used == s->capacity) {
        if (s->dropped < UINT32_MAX) ++s->dropped;
        return ENOSPC;
    }
    s->events[s->used++] = (dl_event){ .at_ns = at_ns - s->origin_ns, .input = input, .detail = detail, .kind = kind };
    return 0;
}

int dl_begin(dl_session *s, uint32_t input, uint64_t release_ns, uint64_t deadline_ns)
{
    if (!s || deadline_ns <= release_ns) return EINVAL;
    int result = dl_mark_at(s, input, DL_RELEASE, release_ns, 0);
    if (result && result != ENOSPC) return result;
    return dl_mark_at(s, input, DL_DEADLINE, deadline_ns, 0);
}

int dl_mark(dl_session *s, uint32_t input, dl_kind kind, int32_t detail)
{
    const uint64_t now = dl_now_ns();
    return now ? dl_mark_at(s, input, kind, now, detail) : EIO;
}

int dl_end(dl_session *s)
{
    if (!s || !s->origin_ns || s->closed) return EINVAL;
    const uint64_t now = dl_now_ns();
    if (now < s->origin_ns) return EIO;
    s->finished_ns = now - s->origin_ns;
    s->closed = 1;
    return 0;
}

static int field(FILE *file, const char *name, const char *value)
{
    if (!value || !*value) return EINVAL;
    fprintf(file, "\"%s\":\"", name);
    for (size_t i = 0; value[i]; ++i) {
        unsigned char c = (unsigned char)value[i];
        if (i == 79 || c < 32 || c > 126) return EINVAL;
        if (c == '\\' || c == '"') fputc('\\', file);
        fputc(c, file);
    }
    fputs("\",", file);
    return 0;
}

int dl_export(FILE *file, const dl_session *s, const dl_metadata *m)
{
    if (!file || !s || !s->closed || !m || !m->inputs || m->inputs > 4096) return EINVAL;
    struct utsname info;
    if (uname(&info) == -1) return errno;
    fputs("{\"schema\":\"deadline-lens/instrumentation/v1\",\"clock\":\"CLOCK_MONOTONIC\",\"unit\":\"ns\",", file);
    if (field(file, "experimentId", m->experiment) || field(file, "task", m->task) ||
        field(file, "workload", m->workload) || field(file, "target", m->target) ||
        field(file, "policy", m->policy) || field(file, "profile", m->profile) || field(file, "factor", m->factor) ||
        field(file, "system", info.sysname) || field(file, "qnxVersion", info.release) ||
        field(file, "guestBuild", info.version) || field(file, "arch", info.machine)) return EINVAL;
    fprintf(file, "\"sdkVersion\":\"%s\",\"durationNs\":%" PRIu64 ",\"inputs\":%u,\"periodUs\":%u,\"deadlineUs\":%u,"
            "\"loadUs\":%u,\"timeoutUs\":%u,\"priorityLow\":%d,\"priorityMid\":%d,\"priorityHigh\":%d,\"inherit\":%d,"
            "\"dropped\":%" PRIu64 ",\"capacity\":%zu,\"eventBytes\":%zu,\"events\":[",
            DL_SDK_VERSION, s->finished_ns, m->inputs, m->period_us, m->deadline_us, m->load_us, m->timeout_us,
            m->priority_low, m->priority_mid, m->priority_high, m->inherit, s->dropped, s->capacity, sizeof(dl_event));
    for (size_t i = 0; i < s->used; ++i) {
        const dl_event *e = &s->events[i];
        fprintf(file, "%s[%" PRIu32 ",\"%s\",%" PRIu64 ",%" PRId32 "]",
                i ? "," : "", e->input, kinds[e->kind], e->at_ns, e->detail);
    }
    fputs("]}\n", file);
    return fflush(file) == EOF || ferror(file) ? EIO : 0;
}
