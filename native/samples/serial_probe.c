#include <ctype.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int main(void)
{
    char nonce[34];

    puts("QNX_LAB_SERIAL_READY");
    fflush(stdout);
    if (fgets(nonce, sizeof(nonce), stdin) == NULL ||
        strlen(nonce) != 33 || nonce[32] != '\n') {
        fputs("QNX_LAB_BAD_CHALLENGE\n", stderr);
        return EXIT_FAILURE;
    }
    for (size_t i = 0; i < 32; ++i) {
        if (!isxdigit((unsigned char)nonce[i])) {
            fputs("QNX_LAB_BAD_CHALLENGE\n", stderr);
            return EXIT_FAILURE;
        }
    }

    nonce[32] = '\0';
    printf("QNX_LINK_%s\n", nonce);
    return EXIT_SUCCESS;
}
