#include "deadline_lens.h"
#include <cerrno>

int main()
{
    dl_event storage[3];
    dl_session session{};
    if (dl_init(&session, storage, 3)) return 1;
    const auto now = dl_now_ns();
    if (dl_begin(&session, 1, now, now + 1000000) || dl_mark(&session, 1, DL_START, 0) ||
        dl_mark(&session, 1, DL_FINISH, 0) != ENOSPC || session.dropped != 1 || dl_end(&session) ||
        dl_mark(&session, 1, DL_FINISH, 0) != EINVAL) return 1;
    const dl_metadata info{ "cpp-overflow", "C++ Buffer Probe", "cpp-probe-v1", "qemu-tcg-pc-1vcpu-256m", "OTHER", "periodic", "none",
        1, 0, 1000, 0, 0, 0, 0, 0, -1 };
    return dl_export(stdout, &session, &info);
}
