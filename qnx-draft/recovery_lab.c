/* QNX SDP 8.0. Run only against the child created by this probe. */
#define _QNX_SOURCE 1
#include <sys/neutrino.h>
#include <sys/netmgr.h>
#include <sys/mman.h>
#include <sys/wait.h>
#include <errno.h>
#include <signal.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdio.h>
#include <time.h>
#include <unistd.h>

enum { HELLO = 1, STALL = 2, STOP = 3, PROBE_PULSE = _PULSE_CODE_MINAVAIL };
static int64_t start_us;

static int64_t monotonic_us(void) {
    struct timespec ts;
    if (clock_gettime(CLOCK_MONOTONIC,&ts) == -1) return -1;
    return (int64_t)ts.tv_sec * 1000000 + ts.tv_nsec / 1000;
}
static int mark(const char *name) {
    const int64_t stamp=monotonic_us();
    if (stamp<start_us) return -1;
    return printf("{\"type\":\"recoveryEvent\",\"kind\":\"%s\",\"atUs\":%lld}\n",name,(long long)(stamp-start_us)) < 0 ? -1 : 0;
}
static int bound(unsigned flags, unsigned ms) {
    uint64_t ns=(uint64_t)ms*1000000;
    struct sigevent event;
    SIGEV_UNBLOCK_INIT(&event);
    return TimerTimeout(CLOCK_MONOTONIC,flags,&event,&ns,NULL);
}
static void child_main(atomic_int *channel_slot) {
    int chid=ChannelCreate(_NTO_CHF_DISCONNECT);
    atomic_store(channel_slot, chid < 0 ? -2 : chid);
    if (chid<0) _exit(11);
    int pulse_seen = 0;
    for (unsigned i=0;i<8;++i) {
        union { struct _pulse pulse; int request; } input={0};
        if (bound(_NTO_TIMEOUT_RECEIVE,1200)==-1) break;
        int rcvid=MsgReceive(chid,&input,sizeof input,NULL);
        if (rcvid<0) break;
        if (!rcvid) {
            if (input.pulse.code==_PULSE_CODE_DISCONNECT) ConnectDetach(input.pulse.scoid);
            if (input.pulse.code==PROBE_PULSE && input.pulse.value.sival_int==42) pulse_seen = 1;
            continue;
        }
        if (input.request==HELLO && !pulse_seen) { MsgError(rcvid, EPROTO); continue; }
        if (input.request==STALL) {
            if (mark("stall-entered")) break;
            const struct timespec delay={0,320000000};
            nanosleep(&delay,NULL);
        }
        MsgReply(rcvid,0,NULL,0);
        if (input.request==STOP) break;
    }
    ChannelDestroy(chid);
    _exit(0);
}
struct child { pid_t pid; int coid; };
static int cleanup(struct child *child,int terminate) {
    if (child->coid>=0) { ConnectDetach(child->coid); child->coid=-1; }
    if (child->pid<=0) return 0;
    /* The PID is this program's unreaped child, and cannot be reused before waitpid. */
    if (terminate && kill(child->pid,SIGKILL)==-1 && errno!=ESRCH) return -1;
    for (unsigned i=0;i<40;++i) {
        int status;
        pid_t done=waitpid(child->pid,&status,WNOHANG);
        if (done==child->pid) { child->pid=-1; return 0; }
        if (done==-1 && errno!=EINTR) { child->pid=-1; return -1; }
        const struct timespec interval={0,10000000};
        nanosleep(&interval,NULL);
    }
    return -1;
}
static int start_child(struct child *child, int replacement) {
    atomic_int *channel_slot=mmap(NULL,sizeof *channel_slot,PROT_READ|PROT_WRITE,MAP_ANON|MAP_SHARED,-1,0);
    if (channel_slot==MAP_FAILED) return -1;
    atomic_init(channel_slot,-1);
    pid_t pid=fork();
    if (!pid) child_main(channel_slot);
    if (pid==-1) { munmap(channel_slot,sizeof *channel_slot); return -1; }
    child->pid=pid;
    if (replacement && mark("replacement-forked")) { munmap(channel_slot,sizeof *channel_slot); return -1; }
    int chid=-1;
    for (unsigned i=0;i<50 && chid==-1;++i) {
        const struct timespec pause={0,10000000};
        chid=atomic_load(channel_slot);
        if (chid==-1) nanosleep(&pause,NULL);
    }
    munmap(channel_slot,sizeof *channel_slot);
    if (chid<0) return -1;
    child->coid=ConnectAttach(ND_LOCAL_NODE,pid,chid,_NTO_SIDE_CHANNEL,0);
    return child->coid<0 ? -1 : 0;
}
static int request(struct child *child,int op) {
    if (op==HELLO && MsgSendPulse(child->coid, -1, PROBE_PULSE, 42)==-1) return -2;
    if (bound(_NTO_TIMEOUT_SEND|_NTO_TIMEOUT_REPLY,100)==-1) return -2;
    return MsgSend(child->coid,&op,sizeof op,NULL,0);
}
int main(void) {
    setvbuf(stdout, NULL, _IOLBF, 0);
    struct child child={.pid=-1,.coid=-1};
    start_us=monotonic_us();
    if (start_us<0 || start_child(&child,0) || request(&child,HELLO)!=0) goto fail;
    if (mark("healthy-reply")) goto fail;
    if (request(&child,STALL)!=-1 || errno!=ETIMEDOUT) goto fail;
    if (mark("send-timeout") || mark("fault-detected")) goto fail;
    if (cleanup(&child,1)) goto fail;
    if (mark("child-exited")) goto fail;
    if (start_child(&child,1)) goto fail;
    if (mark("replacement-ready")) goto fail;
    if (request(&child,HELLO)!=0) goto fail;
    if (mark("reply-resumed")) goto fail;
    if (request(&child,STOP)!=0 || cleanup(&child,0)) goto fail;
    return 0;
fail:
    cleanup(&child,1);
    fputs("Recovery lab stopped before successful completion.\n",stderr);
    return 1;
}
