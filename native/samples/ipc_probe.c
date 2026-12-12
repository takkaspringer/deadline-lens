#include <devctl.h>
#include <errno.h>
#include <fcntl.h>
#include <pthread.h>
#include <sched.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/neutrino.h>
#include <sys/procfs.h>
#include <time.h>
#include <unistd.h>

enum { requests = 100, server_priority = 10, client_priority = 12 };
static const uint64_t timeout_ns = UINT64_C(1000000000);

struct reply {
    unsigned sequence;
    unsigned before_priority;
    unsigned reported_priority;
    unsigned effective_priority;
};

struct client {
    int channel;
    unsigned expected_priority;
    int error;
    struct reply first_reply;
    uint64_t roundtrip_ns[requests];
};

static int compare(const void *left, const void *right)
{
    const uint64_t a = *(const uint64_t *)left;
    const uint64_t b = *(const uint64_t *)right;
    return (a > b) - (a < b);
}

static int set_priority(int priority)
{
    const struct sched_param parameters = { .sched_priority = priority };
    return pthread_setschedparam(pthread_self(), SCHED_FIFO, &parameters);
}

static void *send_requests(void *argument)
{
    struct client *client = argument;
    client->error = set_priority(client_priority);
    if (client->error != 0) return NULL;

    const int connection = ConnectAttach(0, 0, client->channel, _NTO_SIDE_CHANNEL, 0);
    if (connection == -1) {
        client->error = errno;
        return NULL;
    }

    for (unsigned sequence = 0; sequence < requests; ++sequence) {
        struct reply reply = { 0 };
        if (TimerTimeout(CLOCK_MONOTONIC, _NTO_TIMEOUT_SEND | _NTO_TIMEOUT_REPLY,
                         NULL, &timeout_ns, NULL) == -1) {
            client->error = errno;
            break;
        }
        const uint64_t start = clock_gettime_mon_ns();
        const int result = MsgSend(connection, &sequence, sizeof(sequence), &reply, sizeof(reply));
        const uint64_t finish = clock_gettime_mon_ns();
        if (result == -1) {
            client->error = errno;
            break;
        }
        if (reply.sequence != sequence || reply.before_priority != server_priority ||
            reply.effective_priority != client->expected_priority) {
            client->error = EPROTO;
            fprintf(stderr, "IPC unexpected reply: sequence=%u before=%u effective=%u\n",
                    reply.sequence, reply.before_priority, reply.effective_priority);
            break;
        }
        if (sequence == 0) client->first_reply = reply;
        client->roundtrip_ns[sequence] = finish - start;
    }
    ConnectDetach(connection);
    return NULL;
}

static int serve_requests(int channel, int proc_fd, unsigned before_priority)
{
    for (unsigned i = 0; i < requests; ++i) {
        struct reply reply = { 0 };
        if (TimerTimeout(CLOCK_MONOTONIC, _NTO_TIMEOUT_RECEIVE, NULL, &timeout_ns, NULL) == -1) {
            return errno;
        }
        const rcvid_t received = MsgReceive(channel, &reply.sequence, sizeof(reply.sequence), NULL);
        if (received <= 0) return received < 0 ? errno : EPROTO;

        procfs_status status = { .tid = 1 };
        const int result = devctl(proc_fd, DCMD_PROC_TIDSTATUS, &status, sizeof(status), NULL);
        if (result != 0) {
            MsgError(received, result);
            return result;
        }
        reply.before_priority = before_priority;
        reply.reported_priority = status.real_priority;
        reply.effective_priority = status.priority;
        if (MsgReply(received, 0, &reply, sizeof(reply)) == -1) return errno;
    }
    return 0;
}

int main(int argc, char **argv)
{
    if (argc != 2 || (strcmp(argv[1], "inherit") != 0 && strcmp(argv[1], "fixed") != 0)) {
        fprintf(stderr, "Usage: %s inherit|fixed\n", argv[0]);
        return EXIT_FAILURE;
    }
    const int fixed = strcmp(argv[1], "fixed") == 0;
    int result = set_priority(server_priority);
    if (result != 0) {
        fprintf(stderr, "IPC server scheduling: %s\n", strerror(result));
        return EXIT_FAILURE;
    }
    const int proc_fd = open("/proc/self/ctl", O_RDONLY);
    if (proc_fd == -1) {
        perror("IPC open /proc/self/ctl");
        return EXIT_FAILURE;
    }
    procfs_status before = { .tid = 1 };
    result = devctl(proc_fd, DCMD_PROC_TIDSTATUS, &before, sizeof(before), NULL);
    if (result != 0 || before.priority != server_priority) {
        fprintf(stderr, "IPC initial server priority could not be confirmed.\n");
        close(proc_fd);
        return EXIT_FAILURE;
    }
    const int channel = ChannelCreate(_NTO_CHF_PRIVATE | (fixed ? _NTO_CHF_FIXED_PRIORITY : 0));
    if (channel == -1) {
        perror("IPC ChannelCreate");
        close(proc_fd);
        return EXIT_FAILURE;
    }

    struct client client = {
        .channel = channel,
        .expected_priority = fixed ? server_priority : client_priority,
    };
    pthread_t thread;
    result = pthread_create(&thread, NULL, send_requests, &client);
    if (result == 0) {
        result = serve_requests(channel, proc_fd, before.priority);
        const int join_result = pthread_join(thread, NULL);
        if (result == 0) result = join_result != 0 ? join_result : client.error;
    }
    ChannelDestroy(channel);
    close(proc_fd);
    if (result != 0) {
        fprintf(stderr, "IPC probe: %s\n", strerror(result));
        return EXIT_FAILURE;
    }
    qsort(client.roundtrip_ns, requests, sizeof(client.roundtrip_ns[0]), compare);
    printf("IPC_PROBE mode=%s requests=%d server_before=%u server_reported=%u server_effective=%u client_priority=%d "
           "rtt_p50_us=%.3f rtt_p99_us=%.3f rtt_max_us=%.3f\n",
           argv[1], requests, client.first_reply.before_priority,
           client.first_reply.reported_priority, client.first_reply.effective_priority,
           client_priority, client.roundtrip_ns[requests / 2 - 1] / 1000.0,
           client.roundtrip_ns[requests * 99 / 100 - 1] / 1000.0,
           client.roundtrip_ns[requests - 1] / 1000.0);
    return EXIT_SUCCESS;
}
