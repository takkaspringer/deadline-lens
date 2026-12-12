#include <stdio.h>
#include <stdlib.h>
#include <sys/utsname.h>

int main(void)
{
    struct utsname system_info;

    if (uname(&system_info) == -1) {
        perror("uname");
        return EXIT_FAILURE;
    }

    printf("Hello from %s %s (%s)\n", system_info.sysname,
           system_info.release, system_info.machine);
    printf("QNX_OS version=%s node=%s\n", system_info.version, system_info.nodename);
    return EXIT_SUCCESS;
}
