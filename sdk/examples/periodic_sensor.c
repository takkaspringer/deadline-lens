#define _POSIX_C_SOURCE 200809L
#include "workload.h"
#include <inttypes.h>
#include <stdlib.h>
#include <string.h>

enum { inputs = 120, period_us = 10000, deadline_us = 10000, bench_count = 512 };
static dl_event storage[bench_count * 2];
static uint64_t bench_durations[bench_count];

static uint32_t filter(uint32_t value)
{
    for (unsigned i = 0; i < 4500; ++i) value = (value * UINT32_C(1664525) + 1) ^ (value >> 3);
    return value;
}

static int sensor(int loaded, const char *id, const char *target)
{
    dl_session trace;
    if (fifo(11) || dl_init(&trace, storage, sizeof storage / sizeof *storage)) return 1;
    const uint64_t origin = dl_now_ns() + 20000000u;
    volatile uint32_t output = 0;
    for (uint32_t input = 1; input <= inputs; ++input) {
        const uint64_t release = origin + (input - 1) * (period_us * UINT64_C(1000));
        if (dl_begin(&trace, input, release, release + deadline_us * UINT64_C(1000)) || sleep_until(release) ||
            dl_mark(&trace, input, DL_START, 11)) return 1;
        if (loaded && input % 8 == 0) {
            if (dl_mark(&trace, input, DL_MARKER, 1)) return 1;
            busy_cpu(12000000u);
        }
        output ^= filter(input);
        if (dl_mark(&trace, input, DL_FINISH, 0)) return 1;
    }
    const dl_metadata metadata = { id, "Periodic Sensor Processing", "sensor-lcg-v1-120-every8", target, "FIFO", "periodic", "cpu-load",
        inputs, period_us, deadline_us, loaded ? 12000u : 0u, 0, 0, 0, 11, -1 };
    return dl_end(&trace) || dl_export(stdout, &trace, &metadata);
}

static int overhead(int enabled, const char *id, const char *target)
{
    dl_session trace;
    if (fifo(11) || dl_init(&trace, storage, sizeof storage / sizeof *storage)) return 1;
    volatile uint32_t output = 0;
    for (uint32_t input = 1; input <= bench_count; ++input) {
        const uint64_t before = dl_now_ns();
        if (enabled && dl_mark(&trace, input, DL_START, 11)) return 1;
        output ^= filter(input);
        if (enabled && dl_mark(&trace, input, DL_FINISH, 0)) return 1;
        const uint64_t after = dl_now_ns();
        if (!before || after < before) return 1;
        bench_durations[input - 1] = after - before;
    }
    if (dl_end(&trace)) return 1;
    printf("{\"schema\":\"deadline-lens/sdk-overhead/v1\",\"id\":\"%s\",\"recording\":%s,\"deadlineNs\":100000,"
           "\"events\":%zu,\"dropped\":%" PRIu64 ",\"bufferBytes\":%zu,\"allocatedBytes\":%zu,\"unit\":\"ns\",\"samples\":[",
           id, enabled ? "true" : "false", trace.used, trace.dropped, trace.used * sizeof(dl_event), sizeof storage);
    for (size_t i = 0; i < bench_count; ++i) printf("%s%" PRIu64, i ? "," : "", bench_durations[i]);
    puts("]}");
    const dl_metadata metadata = { id, "Marker Overhead", "sensor-lcg-v1-512", target, "FIFO", "periodic", "none",
        bench_count, 0, 100, 0, 0, 0, 0, 11, -1 };
    return enabled ? dl_export(stdout, &trace, &metadata) : 0;
}

int main(int argc, char **argv)
{
    if (argc != 4 || strspn(argv[2], "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_") != strlen(argv[2]) ||
        !*argv[2] || strlen(argv[2]) > 48) return 2;
    if (!strcmp(argv[1], "idle") || !strcmp(argv[1], "loaded")) return sensor(!strcmp(argv[1], "loaded"), argv[2], argv[3]);
    if (!strcmp(argv[1], "off") || !strcmp(argv[1], "on")) return overhead(!strcmp(argv[1], "on"), argv[2], argv[3]);
    return 2;
}
