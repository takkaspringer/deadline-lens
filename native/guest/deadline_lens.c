#include <devctl.h>
#include <errno.h>
#include <fcntl.h>
#include <inttypes.h>
#include <pthread.h>
#include <sched.h>
#include <semaphore.h>
#include <spawn.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/neutrino.h>
#include <sys/procfs.h>
#include <sys/trace.h>
#include <sys/utsname.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

enum { max_events = 512 };
extern char **environ;
static const uint64_t timeout_ns = UINT64_C(2000000000);

struct packet { int stop; };
struct reply { uint64_t start, finish; unsigned priority; };
struct input { unsigned player; uint64_t time_us; };
struct settings { int inherit; unsigned period_us, deadline_us, load_us, high; };
struct course {
    unsigned mode, difficulty, duration_us, interval_us, cues, window_us;
};
struct score { unsigned total[2]; uint32_t used; struct course course; };
struct lab {
    struct settings options;
    int channel, connection, proc;
    sem_t start, finished;
    atomic_bool stop;
    uint64_t middle_start, middle_end;
    pthread_t low_thread, middle_thread;
    int low_started, middle_started, semaphores_ready;
};

struct game {
    struct lab lab;
    struct score score;
    uint64_t origin, last_wake, last_release;
    unsigned count;
    int active;
};

static uint64_t now(void) { return clock_gettime_mon_ns(); }

static int64_t microseconds(uint64_t timestamp, uint64_t origin)
{
    return ((int64_t)timestamp - (int64_t)origin) / 1000;
}

static int wait_until(uint64_t ns)
{
    const struct timespec target = {
        .tv_sec = (time_t)(ns / 1000000000), .tv_nsec = (long)(ns % 1000000000)
    };
    int error;
    do {
        error = clock_nanosleep(CLOCK_MONOTONIC, TIMER_ABSTIME, &target, NULL);
    } while (error == EINTR);
    return error;
}

static int wait_sem(sem_t *sem)
{
    int result;
    do { result = sem_wait(sem); } while (result == -1 && errno == EINTR);
    return result;
}

static int worker(pthread_t *thread, unsigned priority, void *(*entry)(void *), void *arg)
{
    pthread_attr_t attributes;
    int error = pthread_attr_init(&attributes);
    if (error != 0) return error;
    const struct sched_param schedule = { .sched_priority = (int)priority };
    if ((error = pthread_attr_setinheritsched(&attributes, PTHREAD_EXPLICIT_SCHED)) == 0 &&
        (error = pthread_attr_setschedpolicy(&attributes, SCHED_FIFO)) == 0 &&
        (error = pthread_attr_setschedparam(&attributes, &schedule)) == 0)
        error = pthread_create(thread, &attributes, entry, arg);
    pthread_attr_destroy(&attributes);
    return error;
}

static void *low_worker(void *argument)
{
    struct lab *lab = argument;
    struct packet packet;
    for (;;) {
        rcvid_t request = MsgReceive(lab->channel, &packet, sizeof(packet), NULL);
        if (request < 0 && errno == EINTR) continue;
        if (request <= 0) break;
        if (packet.stop) { MsgReply(request, 0, NULL, 0); break; }
        struct reply response = { .start = now() };
        const int tid = gettid();
        procfs_status status = { .tid = tid };
        int result = devctl(lab->proc, DCMD_PROC_TIDSTATUS, &status, sizeof(status), NULL);
        if (result != 0 || status.tid != tid) {
            MsgError(request, result != 0 ? result : ESRCH);
            continue;
        }
        response.priority = status.priority;
        volatile uint32_t value = 1;
        for (unsigned i = 0; i < 25000; ++i) value = value * UINT32_C(1664525) + 1;
        response.finish = now();
        MsgReply(request, 0, &response, sizeof(response));
    }
    return NULL;
}

static uint64_t cpu_time(void)
{
    struct timespec ts;
    if (clock_gettime(CLOCK_THREAD_CPUTIME_ID, &ts) != 0) return 0;
    return (uint64_t)ts.tv_sec * UINT64_C(1000000000) + (uint64_t)ts.tv_nsec;
}

static void *middle_worker(void *argument)
{
    struct lab *lab = argument;
    while (wait_sem(&lab->start) == 0 && !atomic_load(&lab->stop)) {
        lab->middle_start = now();
        uint64_t start_cpu = cpu_time();
        uint64_t wall_limit = lab->middle_start + UINT64_C(250000000);
        uint64_t budget = (uint64_t)lab->options.load_us * 1000;
        volatile uint32_t value = 1;
        while (cpu_time() - start_cpu < budget && now() < wall_limit) {
            for (unsigned i = 0; i < 1024; ++i) value = value * UINT32_C(1664525) + 1;
        }
        lab->middle_end = now();
        sem_post(&lab->finished);
    }
    return NULL;
}

static int course_config(struct course *course, unsigned mode, unsigned difficulty, unsigned seconds)
{
    static const unsigned durations[] = { 36000000, 24000000, 36000000, 18000000 };
    static const unsigned intervals[] = { 3000000, 2500000, 3000000, 2500000 };
    static const unsigned cues[] = { 11, 9, 11, 6 };
    static const unsigned windows[] = { 500000, 400000, 260000 };
    if (mode > 3 || difficulty > 2 || (!mode && (difficulty != 1 || seconds)) ||
        (seconds && seconds != 30 && seconds != 60)) return -1;
    *course = (struct course){ mode, difficulty, durations[mode], intervals[mode], cues[mode], windows[difficulty] };
    if (seconds) {
        course->duration_us = seconds * 1000000;
        course->cues = (course->duration_us - 1) / course->interval_us;
    }
    return 0;
}

struct judgment { unsigned cue, points; int64_t offset; const char *grade, *reason; };

static struct judgment score_hit(struct score *score, struct input event, int missed)
{
    const struct course course = score->course;
    struct judgment hit = { .grade = "miss", .reason = "window" };
    if (!event.player) {
        hit.grade = hit.reason = "probe";
        return hit;
    }
    hit.cue = (unsigned)((event.time_us + course.interval_us / 2) / course.interval_us);
    hit.offset = (int64_t)event.time_us - (int64_t)hit.cue * course.interval_us;
    const int64_t absolute = llabs(hit.offset);
    if (!hit.cue || hit.cue > course.cues || absolute > course.window_us) return hit;
    const unsigned player = course.mode == 1 || course.mode == 3 ? 1 : (hit.cue - 1) % 2 + 1;
    hit.reason = "turn";
    if (event.player != player) return hit;
    const uint32_t bit = UINT32_C(1) << hit.cue;
    hit.reason = "duplicate";
    if (score->used & bit) return hit;
    score->used |= bit;
    unsigned base;
    if (absolute * 100 <= course.window_us * 30) {
        hit.grade = "perfect";
        base = 100;
    } else if (absolute * 100 <= course.window_us * 65) {
        hit.grade = "great";
        base = 75;
    } else {
        hit.grade = "ok";
        base = 50;
    }
    if (!course.mode) base = 100;
    hit.points = missed ? base / 2 : base;
    hit.reason = missed ? "deadline" : "pass";
    score->total[event.player - 1] += hit.points;
    return hit;
}

static int sample(struct lab *lab, struct score *score, struct input input, unsigned index,
                  uint64_t origin, uint64_t release, uint64_t received, uint64_t *last_wake,
                  uint64_t *last_release)
{
    const uint64_t deadline = release + (uint64_t)lab->options.deadline_us * 1000;
    if (wait_until(release) != 0) return -1;
    const uint64_t wake = now();
    const uint64_t middle_ready = lab->options.load_us ? now() : 0;
    if (middle_ready && sem_post(&lab->start) != 0) return -1;
    const uint64_t send = now();
    if (TimerTimeout(CLOCK_MONOTONIC, _NTO_TIMEOUT_SEND | _NTO_TIMEOUT_REPLY,
                     NULL, &timeout_ns, NULL) == -1) return -1;
    const struct packet packet = { 0 };
    struct reply reply;
    if (MsgSend(lab->connection, &packet, sizeof(packet), &reply, sizeof(reply)) == -1)
        return -1;
    const uint64_t finish = now();
    const int missed = finish > deadline;
    const int64_t jitter = *last_wake
        ? llabs(microseconds(wake, *last_wake) - microseconds(release, *last_release)) : 0;
    *last_wake = wake;
    *last_release = release;
    if (middle_ready && wait_sem(&lab->finished) != 0) return -1;

    const struct judgment hit = score_hit(score, input, missed);
    char reception[32] = "null";
    if (received) snprintf(reception, sizeof(reception), "%" PRId64, microseconds(received, origin));
    char middle[164] = "";
    if (middle_ready) {
        snprintf(middle, sizeof(middle),
                 ",\"middleReadyUs\":%" PRId64 ",\"middleStartUs\":%" PRId64 ",\"middleEndUs\":%" PRId64,
                 microseconds(middle_ready, origin), microseconds(lab->middle_start, origin),
                 microseconds(lab->middle_end, origin));
    }
    printf("{\"type\":\"sample\",\"index\":%u,\"player\":%u,\"inputUs\":%" PRIu64
           ",\"releaseUs\":%" PRId64 ",\"receivedUs\":%s,\"wakeUs\":%" PRId64
           ",\"sendUs\":%" PRId64 ",\"lowStartUs\":%" PRId64 ",\"lowEndUs\":%" PRId64
           ",\"doneUs\":%" PRId64 ",\"deadlineUs\":%" PRId64 ",\"wakeDelayUs\":%" PRId64
           ",\"workUs\":%" PRId64 ",\"ipcUs\":%" PRId64 ",\"jitterUs\":%" PRId64
           ",\"miss\":%d,\"priority\":%u,\"points\":%u,\"score1\":%u,\"score2\":%u,\"reason\":\"%s\""
           ",\"cue\":%u,\"offsetUs\":%" PRId64 ",\"grade\":\"%s\"%s}\n",
           index, input.player, input.time_us, microseconds(release, origin),
           reception, microseconds(wake, origin),
           microseconds(send, origin), microseconds(reply.start, origin), microseconds(reply.finish, origin),
           microseconds(finish, origin), microseconds(deadline, origin),
           microseconds(wake, release), microseconds(reply.finish, reply.start),
           microseconds(finish, send), jitter, missed, reply.priority, hit.points,
           score->total[0], score->total[1], hit.reason, hit.cue, hit.offset, hit.grade, middle);
    return 0;
}

static int read_events(char *data, struct input *events, unsigned count)
{
    uint64_t previous = 0;
    for (unsigned i = 0; i < count; ++i) {
        uint64_t time;
        unsigned player;
        int used = 0;
        if (sscanf(data, "%" SCNu64 ":%u%n", &time, &player, &used) != 2 ||
            player > 2 || time < previous || time > UINT64_C(60000000)) return -1;
        events[i] = (struct input){ player, time };
        previous = time;
        data += used;
        if (i + 1 < count && *data++ != ',') return -1;
    }
    return *data == '\n' || *data == '\0' ? 0 : -1;
}

static void close_lab(struct lab *lab)
{
    if (lab->channel >= 0) ChannelDestroy(lab->channel);
    if (lab->middle_started) {
        atomic_store(&lab->stop, 1);
        sem_post(&lab->start);
        pthread_join(lab->middle_thread, NULL);
    }
    if (lab->low_started) pthread_join(lab->low_thread, NULL);
    if (lab->connection >= 0) ConnectDetach(lab->connection);
    if (lab->proc >= 0) close(lab->proc);
    if (lab->semaphores_ready) {
        sem_destroy(&lab->finished);
        sem_destroy(&lab->start);
    }
}

static int open_lab(struct lab *lab, struct settings options)
{
    memset(lab, 0, sizeof(*lab));
    lab->options = options;
    lab->channel = lab->connection = lab->proc = -1;
    atomic_init(&lab->stop, 0);
    const struct sched_param prio = { .sched_priority = (int)options.high };
    if (pthread_setschedparam(pthread_self(), SCHED_FIFO, &prio) != 0) return -1;
    if (sem_init(&lab->start, 0, 0) != 0) return -1;
    if (sem_init(&lab->finished, 0, 0) != 0) { sem_destroy(&lab->start); return -1; }
    lab->semaphores_ready = 1;
    lab->proc = open("/proc/self/ctl", O_RDONLY);
    lab->channel = ChannelCreate(_NTO_CHF_PRIVATE | (options.inherit ? 0 : _NTO_CHF_FIXED_PRIORITY));
    if (lab->proc < 0 || lab->channel < 0) goto failed;
    lab->connection = ConnectAttach(0, 0, lab->channel, _NTO_SIDE_CHANNEL, 0);
    if (lab->connection < 0 || worker(&lab->low_thread, options.high - 2, low_worker, lab) != 0)
        goto failed;
    lab->low_started = 1;
    if (options.load_us && worker(&lab->middle_thread, options.high - 1, middle_worker, lab) != 0)
        goto failed;
    lab->middle_started = options.load_us != 0;
    return 0;
failed:
    close_lab(lab);
    return -1;
}

static int run(struct settings options, struct course course, const struct input *events, unsigned count)
{
    struct lab lab;
    if (open_lab(&lab, options) != 0) return -1;
    struct score score = { .course = course };
    int result = 0;
    uint64_t last_wake = 0, last_release = 0;
    uint64_t origin = now() + UINT64_C(30000000);
    printf("{\"type\":\"run\",\"mode\":\"%s\",\"periodUs\":%u,\"deadlineUs\":%u,\"loadUs\":%u,\"high\":%u,"
           "\"count\":%u,\"modeId\":%u,\"difficultyId\":%u}\n",
           options.inherit ? "inherit" : "fixed", options.period_us, options.deadline_us, options.load_us, options.high,
           count, course.mode, course.difficulty);
    for (unsigned i = 0; i < count && result == 0; ++i)
        result = sample(&lab, &score, events[i], i, origin, origin + events[i].time_us * 1000,
                        0, &last_wake, &last_release);
    close_lab(&lab);
    return result;
}

int main(void)
{
    setvbuf(stdout, NULL, _IOLBF, 0);
    struct utsname info;
    if (uname(&info) != 0) return EXIT_FAILURE;
    const uint64_t cycles = ClockCycles();
    const int trace_support = TraceEvent(_NTO_TRACE_QUERYSUPPORT);
    printf("{\"type\":\"hello\",\"system\":\"%s\",\"release\":\"%s\",\"version\":\"%s\",\"machine\":\"%s\","
           "\"clockCyclesAdvancing\":%s,\"instrumentedKernel\":%s,\"traceVersion\":%d}\n",
           info.sysname, info.release, info.version, info.machine, ClockCycles() > cycles ? "true" : "false",
           trace_support == _NTO_TRACE_SUPPINSTR ? "true" : "false", TraceEvent(_NTO_TRACE_QUERYVERSION));
    char line[8192];
    struct game game = { 0 };
    while (fgets(line, sizeof(line), stdin)) {
        unsigned mode = 0, difficulty = 1, seconds = 0;
        int play_end = 0;
        if (!game.active && (strcmp(line, "GAME\n") == 0 ||
                (sscanf(line, "PLAY %u %u%n", &mode, &difficulty, &play_end) == 2 && line[play_end] == '\n') ||
                (sscanf(line, "PLAY3 %u %u %u%n", &mode, &difficulty, &seconds, &play_end) == 3 && line[play_end] == '\n'))) {
            const struct settings options = { .inherit = 1, .period_us = 10000, .deadline_us = 10000, .high = 12 };
            game.score = (struct score){ 0 };
            if (course_config(&game.score.course, mode, difficulty, seconds) != 0) {
                puts("{\"type\":\"error\",\"message\":\"Invalid relay course\"}");
                continue;
            }
            if (open_lab(&game.lab, options) != 0) {
                puts("{\"type\":\"error\",\"message\":\"Could not start QNX relay\"}");
                continue;
            }
            game.count = 0;
            game.last_wake = game.last_release = 0;
            game.origin = now();
            game.active = 1;
            const struct course course = game.score.course;
            printf("{\"type\":\"gameStart\",\"durationUs\":%u,\"periodUs\":10000,"
                   "\"intervalUs\":%u,\"windowUs\":%u,\"cues\":%u,\"modeId\":%u,\"difficultyId\":%u}\n",
                   course.duration_us, course.interval_us, course.window_us, course.cues, mode, difficulty);
            continue;
        }
        if (strcmp(line, "STOP\n") == 0 && game.active) {
            close_lab(&game.lab);
            game.active = 0;
            printf("{\"type\":\"gameDone\",\"score1\":%u,\"score2\":%u,\"count\":%u}\n",
                   game.score.total[0], game.score.total[1], game.count);
            continue;
        }
        if (game.active) {
            struct input event;
            int end = 0;
            const uint64_t arrived = now();
            if (sscanf(line, "HIT %u %" SCNu64 "%n", &event.player, &event.time_us, &end) != 2 ||
                line[end] != '\n' || event.player < 1 || event.player > 2 ||
                event.time_us > game.score.course.duration_us || game.count >= max_events) {
                puts("{\"type\":\"error\",\"message\":\"Invalid relay input\"}");
                continue;
            }
            const uint64_t period = (uint64_t)game.lab.options.period_us * 1000;
            const uint64_t release = game.origin + ((arrived - game.origin + period - 1) / period) * period;
            if (sample(&game.lab, &game.score, event, game.count++, game.origin, release,
                       arrived, &game.last_wake, &game.last_release) != 0)
                puts("{\"type\":\"error\",\"message\":\"QNX relay IPC failed\"}");
            continue;
        }
        if (strcmp(line, "RECOVERY\n") == 0) {
            pid_t pid;
            char *const args[] = { "recovery_lab", NULL };
            int status;
            pid_t reaped = -1;
            if (posix_spawn(&pid, "/proc/boot/recovery_lab", NULL, NULL, args, environ) == 0) {
                do { reaped = waitpid(pid, &status, 0); } while (reaped == -1 && errno == EINTR);
            }
            if (reaped > 0 && WIFEXITED(status) && WEXITSTATUS(status) == 0)
                puts("{\"type\":\"recoveryDone\"}");
            else
                puts("{\"type\":\"error\",\"message\":\"Dedicated QNX recovery probe failed\"}");
            continue;
        }
        struct settings options = { 0 };
        struct input events[max_events];
        unsigned count, inherit;
        int offset = 0;
        mode = 0;
        difficulty = 1;
        seconds = 0;
        const int explicit_deadline = strncmp(line, "RACE3 ", 6) == 0;
        if (explicit_deadline)
            sscanf(line, "RACE3 %u %u %u %u %u %u %u %u %u %n", &inherit, &options.period_us,
                   &options.deadline_us, &options.load_us, &options.high, &count, &mode, &difficulty, &seconds, &offset);
        else if (strncmp(line, "RACE ", 5) == 0)
            sscanf(line, "RACE %u %u %u %u %u %u %u %n", &inherit, &options.period_us,
                   &options.load_us, &options.high, &count, &mode, &difficulty, &offset);
        else
            sscanf(line, "RUN %u %u %u %u %u %n", &inherit, &options.period_us,
                   &options.load_us, &options.high, &count, &offset);
        if (!explicit_deadline) options.deadline_us = options.period_us;
        struct course course;
        if (!offset || course_config(&course, mode, difficulty, seconds) != 0 ||
            inherit > 1 || options.period_us < 5000 || options.period_us > 100000 ||
            options.deadline_us < 5000 || options.deadline_us > 100000 ||
            options.load_us > 20000 || options.high < 3 || options.high > 63 ||
            count == 0 || count > max_events || read_events(line + offset, events, count) != 0) {
            puts("{\"type\":\"error\",\"message\":\"Invalid guest command or replay\"}");
            continue;
        }
        options.inherit = (int)inherit;
        if (run(options, course, events, count) == 0) puts("{\"type\":\"done\"}");
        else puts("{\"type\":\"error\",\"message\":\"QNX scheduling or IPC failed\"}");
    }
    if (game.active) close_lab(&game.lab);
    return EXIT_SUCCESS;
}
