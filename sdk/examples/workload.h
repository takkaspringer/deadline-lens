#ifndef DEADLINE_LENS_EXAMPLE_WORKLOAD_H
#define DEADLINE_LENS_EXAMPLE_WORKLOAD_H
#include "deadline_lens.h"
#include <errno.h>
#include <pthread.h>
#include <sched.h>
#include <time.h>

static inline int sleep_until(uint64_t when)
{
    struct timespec time = { (time_t)(when / 1000000000u), (long)(when % 1000000000u) };
    int error;
    do { error = clock_nanosleep(CLOCK_MONOTONIC, TIMER_ABSTIME, &time, NULL); } while (error == EINTR);
    return error;
}

static inline int fifo(int priority)
{
    const struct sched_param param = { .sched_priority = priority };
    return pthread_setschedparam(pthread_self(), SCHED_FIFO, &param);
}

static inline uint64_t thread_ns(void)
{
    struct timespec t;
    if (clock_gettime(CLOCK_THREAD_CPUTIME_ID, &t)) return 0;
    return (uint64_t)t.tv_sec * UINT64_C(1000000000) + (uint64_t)t.tv_nsec;
}

static inline void busy_cpu(uint64_t budget)
{
    const uint64_t cpu = thread_ns(), bound = dl_now_ns() + 100000000u;
    volatile uint32_t state = 1;
    if (!cpu) return;
    while (thread_ns() - cpu < budget && dl_now_ns() < bound) {
        for (unsigned i = 0; i < 256; ++i) state = state * UINT32_C(1664525) + 1;
    }
}
#endif
