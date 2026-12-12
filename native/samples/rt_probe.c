#define _POSIX_C_SOURCE 200809L

#include <errno.h>
#include <inttypes.h>
#include <pthread.h>
#include <sched.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

enum {
    sample_count = 200,
    period_ns = 10000000,
    ns_per_second = 1000000000,
    work_iterations = 50000
};

struct measurement {
    int64_t wake[sample_count];
    int64_t work[sample_count];
    int64_t jitter[sample_count - 1];
    unsigned late_releases;
    unsigned missed_deadlines;
};

static int64_t nanoseconds(struct timespec timestamp)
{
    return (int64_t)timestamp.tv_sec * ns_per_second + timestamp.tv_nsec;
}

static int compare_samples(const void *left, const void *right)
{
    const int64_t a = *(const int64_t *)left;
    const int64_t b = *(const int64_t *)right;

    return (a > b) - (a < b);
}

static void *cpu_load(void *argument)
{
    const atomic_bool *stop = argument;
    volatile uint32_t value = 1;

    while (!atomic_load_explicit(stop, memory_order_relaxed)) {
        for (unsigned i = 0; i < 10000; ++i) {
            value = value * UINT32_C(1664525) + UINT32_C(1013904223);
        }
    }
    return NULL;
}

static int start_load(pthread_t *thread, atomic_bool *stop)
{
    pthread_attr_t attributes;
    int result = pthread_attr_init(&attributes);
    if (result != 0) {
        return result;
    }

    const struct sched_param priority = { .sched_priority = 10 };
    result = pthread_attr_setinheritsched(&attributes, PTHREAD_EXPLICIT_SCHED);
    if (result == 0) {
        result = pthread_attr_setschedpolicy(&attributes, SCHED_RR);
    }
    if (result == 0) {
        result = pthread_attr_setschedparam(&attributes, &priority);
    }
    if (result == 0) {
        result = pthread_create(thread, &attributes, cpu_load, stop);
    }
    pthread_attr_destroy(&attributes);
    return result;
}

static int measure(struct measurement *metrics, size_t count)
{
    struct timespec now;
    if (clock_gettime(CLOCK_MONOTONIC, &now) != 0) {
        return errno;
    }
    int64_t target_ns = nanoseconds(now);
    int64_t last_wake_ns = 0;
    volatile uint32_t work = 1;

    for (size_t i = 0; i < count; ++i) {
        target_ns += period_ns;
        const struct timespec target = {
            .tv_sec = (time_t)(target_ns / ns_per_second),
            .tv_nsec = (long)(target_ns % ns_per_second),
        };
        int result;
        do {
            result = clock_nanosleep(CLOCK_MONOTONIC, TIMER_ABSTIME, &target, NULL);
        } while (result == EINTR);
        if (result != 0) {
            return result;
        }
        if (clock_gettime(CLOCK_MONOTONIC, &now) != 0) {
            return errno;
        }

        const int64_t wake_ns = nanoseconds(now);
        const int64_t lateness = wake_ns - target_ns;
        metrics->wake[i] = lateness > 0 ? lateness : 0;
        metrics->late_releases += metrics->wake[i] >= period_ns;
        if (i > 0) {
            metrics->jitter[i - 1] = llabs(wake_ns - last_wake_ns - period_ns);
        }
        last_wake_ns = wake_ns;

        for (unsigned iteration = 0; iteration < work_iterations; ++iteration) {
            work = work * UINT32_C(1664525) + UINT32_C(1013904223);
        }
        if (clock_gettime(CLOCK_MONOTONIC, &now) != 0) {
            return errno;
        }
        const int64_t finish_ns = nanoseconds(now);
        metrics->work[i] = finish_ns - wake_ns;
        metrics->missed_deadlines += finish_ns > target_ns + period_ns;
    }
    return 0;
}

static double percentile_us(const int64_t *sorted, size_t count, size_t percentile)
{
    return sorted[(count * percentile + 99) / 100 - 1] / 1000.0;
}

static void report(const char *mode, int priority, struct measurement *metrics, size_t count)
{
    qsort(metrics->wake, count, sizeof(metrics->wake[0]), compare_samples);
    qsort(metrics->work, count, sizeof(metrics->work[0]), compare_samples);
    qsort(metrics->jitter, count - 1, sizeof(metrics->jitter[0]), compare_samples);
    printf("RT_PROBE mode=%s priority=%d samples=%zu period_us=%d "
           "wake_p50_us=%.3f wake_p99_us=%.3f wake_max_us=%.3f "
           "work_p50_us=%.3f work_p99_us=%.3f work_max_us=%.3f "
           "jitter_p99_us=%.3f jitter_max_us=%.3f late_releases=%u missed_deadlines=%u\n",
           mode, priority, count, period_ns / 1000,
           percentile_us(metrics->wake, count, 50), percentile_us(metrics->wake, count, 99),
           percentile_us(metrics->wake, count, 100),
           percentile_us(metrics->work, count, 50), percentile_us(metrics->work, count, 99),
           percentile_us(metrics->work, count, 100),
           percentile_us(metrics->jitter, count - 1, 99),
           percentile_us(metrics->jitter, count - 1, 100),
           metrics->late_releases, metrics->missed_deadlines);
}

int main(int argc, char **argv)
{
    if (argc != 2 ||
        (strcmp(argv[1], "rr-idle") != 0 &&
         strcmp(argv[1], "rr-load") != 0 &&
         strcmp(argv[1], "fifo-load") != 0 &&
         strcmp(argv[1], "rr-switch") != 0)) {
        fprintf(stderr, "Usage: %s rr-idle|rr-load|fifo-load|rr-switch\n", argv[0]);
        return EXIT_FAILURE;
    }

    const int fifo = strcmp(argv[1], "fifo-load") == 0;
    const int switch_load = strcmp(argv[1], "rr-switch") == 0;
    const int loaded = strcmp(argv[1], "rr-load") == 0 || fifo || switch_load;
    const struct sched_param requested = { .sched_priority = fifo ? 12 : 10 };
    int result = pthread_setschedparam(pthread_self(), fifo ? SCHED_FIFO : SCHED_RR,
                                       &requested);
    if (result != 0) {
        fprintf(stderr, "pthread_setschedparam: %s\n", strerror(result));
        return EXIT_FAILURE;
    }

    int policy;
    struct sched_param applied;
    result = pthread_getschedparam(pthread_self(), &policy, &applied);
    if (result != 0 || policy != (fifo ? SCHED_FIFO : SCHED_RR) ||
        applied.sched_priority != requested.sched_priority) {
        fprintf(stderr, "Could not verify the requested scheduling policy and priority.\n");
        return EXIT_FAILURE;
    }

    struct measurement before_load = { 0 };
    const size_t count = switch_load ? sample_count / 2 : sample_count;
    if (switch_load && (result = measure(&before_load, count)) != 0) {
        fprintf(stderr, "measure before load: %s\n", strerror(result));
        return EXIT_FAILURE;
    }

    pthread_t worker;
    atomic_bool stop = ATOMIC_VAR_INIT(0);
    if (loaded) {
        result = start_load(&worker, &stop);
        if (result != 0) {
            fprintf(stderr, "start load: %s\n", strerror(result));
            return EXIT_FAILURE;
        }
    }

    struct measurement metrics = { 0 };
    result = measure(&metrics, count);
    if (loaded) {
        atomic_store_explicit(&stop, 1, memory_order_relaxed);
        int join_result = pthread_join(worker, NULL);
        if (result == 0) {
            result = join_result;
        }
    }
    if (result != 0) {
        fprintf(stderr, "measure: %s\n", strerror(result));
        return EXIT_FAILURE;
    }

    if (switch_load) {
        report("rr-switch-before", applied.sched_priority, &before_load, count);
    }
    report(switch_load ? "rr-switch-after" : argv[1], applied.sched_priority, &metrics, count);
    return EXIT_SUCCESS;
}
