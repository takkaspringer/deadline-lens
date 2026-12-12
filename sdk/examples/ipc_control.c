#define _QNX_SOURCE 1
#include "workload.h"
#include <semaphore.h>
#include <stdlib.h>
#include <string.h>
#include <sys/neutrino.h>

enum { samples = 36, period_us = 40000, deadline_us = 10000 };
static const uint64_t timeout_ns = 500000000u;
static dl_event storage[samples * 10];

struct service { int channel, server_error, load_error; sem_t start, done; };
struct answer { uint32_t input; uint64_t received, finished; };

static int wait_sem(sem_t *semaphore)
{
    int result;
    do { result = sem_wait(semaphore); } while (result == -1 && errno == EINTR);
    return result;
}

static void *compete(void *arg)
{
    struct service *service = arg;
    service->load_error = fifo(11);
    for (int i = 0; !service->load_error && i < samples; ++i) {
        if (wait_sem(&service->start)) return NULL;
        busy_cpu(12000000u);
        sem_post(&service->done);
    }
    return NULL;
}

static void *serve_control(void *arg)
{
    struct service *service = arg;
    service->server_error = fifo(10);
    for (int i = 0; !service->server_error && i < samples; ++i) {
        struct answer reply = { 0 };
        if (TimerTimeout(CLOCK_MONOTONIC, _NTO_TIMEOUT_RECEIVE, NULL, &timeout_ns, NULL) == -1) break;
        const rcvid_t message = MsgReceive(service->channel, &reply.input, sizeof reply.input, NULL);
        if (message <= 0) break;
        reply.received = dl_now_ns();
        busy_cpu(100000u);
        reply.finished = dl_now_ns();
        if (MsgReply(message, 0, &reply, sizeof reply) == -1) break;
    }
    return NULL;
}

int main(int argc, char **argv)
{
    if (argc != 4 || (strcmp(argv[1], "fixed") && strcmp(argv[1], "inherit"))) return 2;
    const int inherit = !strcmp(argv[1], "inherit");
    struct service service = { 0 };
    if (fifo(12) || sem_init(&service.start, 0, 0) || sem_init(&service.done, 0, 0)) return 1;
    service.channel = ChannelCreate(_NTO_CHF_PRIVATE | (inherit ? 0 : _NTO_CHF_FIXED_PRIORITY));
    if (service.channel < 0) return 1;
    const int coid = ConnectAttach(0, 0, service.channel, _NTO_SIDE_CHANNEL, 0);
    pthread_t server, load;
    if (coid < 0 || pthread_create(&server, NULL, serve_control, &service) || pthread_create(&load, NULL, compete, &service)) return 1;

    dl_session trace;
    if (dl_init(&trace, storage, sizeof storage / sizeof *storage)) return 1;
    const uint64_t base = dl_now_ns() + 35000000u;
    int failure = 0;
    for (uint32_t i = 1; i <= samples; ++i) {
        const uint64_t release = base + (i - 1) * (period_us * UINT64_C(1000));
        if (dl_begin(&trace, i, release, release + deadline_us * UINT64_C(1000)) || sleep_until(release) ||
            dl_mark(&trace, i, DL_START, 12) || sem_post(&service.start) ||
            dl_mark(&trace, i, DL_SEND, 0) ||
            TimerTimeout(CLOCK_MONOTONIC, _NTO_TIMEOUT_SEND | _NTO_TIMEOUT_REPLY, NULL, &timeout_ns, NULL) == -1) return 1;
        struct answer reply;
        const int result = MsgSend(coid, &i, sizeof i, &reply, sizeof reply);
        const int error = result == -1 ? errno : 0;
        const uint64_t done = dl_now_ns();
        if (result == -1 || reply.input != i) {
            failure = dl_mark_at(&trace, i, error == ETIMEDOUT ? DL_TIMEOUT : DL_ERROR, done, error ? error : EPROTO);
        } else {
            failure = dl_mark_at(&trace, i, DL_RECEIVE, reply.received, 0) ||
                dl_mark_at(&trace, i, DL_WORK_BEGIN, reply.received, 0) || dl_mark_at(&trace, i, DL_WORK_END, reply.finished, 0) ||
                dl_mark_at(&trace, i, DL_REPLY, done, 0) || dl_mark_at(&trace, i, DL_FINISH, done, 0);
        }
        const uint64_t limit = dl_now_ns() + 300000000u;
        for (;;) {
            if (!sem_trywait(&service.done)) break;
            if ((errno != EAGAIN && errno != EINTR) || dl_now_ns() >= limit || sleep_until(dl_now_ns() + 1000000u)) return 1;
        }
        if (failure) return 1;
    }
    pthread_join(server, NULL);
    pthread_join(load, NULL);
    if (service.server_error || service.load_error) return 1;
    ConnectDetach(coid);
    ChannelDestroy(service.channel);
    sem_destroy(&service.start);
    sem_destroy(&service.done);
    const dl_metadata metadata = { argv[2], "IPC Control Service", "ipc-control-v1-36", argv[3], "FIFO", "ipc", "inheritance",
        samples, period_us, deadline_us, 12000, 500000, 10, 11, 12, inherit };
    return dl_end(&trace) || dl_export(stdout, &trace, &metadata);
}
