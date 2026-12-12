@echo off
setlocal
set "QNX_LAB_ROOT=%~dp0.."
if not defined QNX_LAB_SDP set "QNX_LAB_SDP=%QNX_LAB_ROOT%\tools\qnx800"
if not "%~1"=="" set "QNX_LAB_SDP=%~1"

if not exist "%QNX_LAB_SDP%\qnxsdp-env.bat" (
    echo QNX SDP environment script not found in "%QNX_LAB_SDP%". 1>&2
    exit /b 2
)

if not defined QNX_LAB_ARTIFACTS set "QNX_LAB_ARTIFACTS=%QNX_LAB_ROOT%\vm"
pushd "%QNX_LAB_ARTIFACTS%" || exit /b 1
call "%QNX_LAB_SDP%\qnxsdp-env.bat" >nul || goto :failure
@echo off
if defined QNX_LAB_CONFIGURATION (
    set "QNX_CONFIGURATION_EXCLUSIVE=%QNX_LAB_CONFIGURATION%"
    set "QNX_CONFIGURATION=%QNX_LAB_CONFIGURATION%"
)
if "%QNX_LAB_PROFILE%"=="lens" goto :lens
if "%QNX_LAB_PROFILE%"=="sdk" goto :sdk
qcc -Vgcc_ntox86_64 -Wall -Wextra -Werror -O2 "%QNX_LAB_ROOT%\samples\hello.c" -o hello || goto :failure
qcc -Vgcc_ntox86_64 -Wall -Wextra -Werror -O2 "%QNX_LAB_ROOT%\samples\serial_probe.c" -o serial_probe || goto :failure
qcc -Vgcc_ntox86_64 -std=c11 -Wall -Wextra -Werror -O2 "%QNX_LAB_ROOT%\samples\rt_probe.c" -o rt_probe || goto :failure
qcc -Vgcc_ntox86_64 -std=gnu11 -Wall -Wextra -Werror -O2 "%QNX_LAB_ROOT%\samples\ipc_probe.c" -o ipc_probe || goto :failure
mkifs -v "%QNX_LAB_ROOT%\vm\qnx-lab.build" qnx-lab.ifs || goto :failure
popd
exit /b 0

:lens
ntox86_64-gcc --version || goto :failure
qcc -Vgcc_ntox86_64 -std=gnu11 -Wall -Wextra -Werror -O2 "%QNX_LAB_ROOT%\guest\deadline_lens.c" -o deadline_lens || goto :failure
qcc -Vgcc_ntox86_64 -std=gnu11 -Wall -Wextra -Werror -O2 "%QNX_LAB_ROOT%\..\qnx-draft\recovery_lab.c" -o recovery_lab || goto :failure
mkifs "%QNX_LAB_ROOT%\vm\deadline-lens.build" deadline-lens.ifs || goto :failure
popd
exit /b 0

:failure
set "QNX_LAB_EXIT=%ERRORLEVEL%"
popd
exit /b %QNX_LAB_EXIT%

:sdk
set "DL_SDK=%QNX_LAB_ROOT%\..\sdk"
ntox86_64-gcc --version || goto :failure
qcc -Vgcc_ntox86_64 -std=c11 -Wall -Wextra -Werror -O2 -I"%DL_SDK%" -c "%DL_SDK%\deadline_lens.c" -o deadline_lens_sdk.o || goto :failure
ntox86_64-ar rcs libdeadline_lens.a deadline_lens_sdk.o || goto :failure
qcc -Vgcc_ntox86_64 -std=c11 -Wall -Wextra -Werror -O2 -I"%DL_SDK%" "%DL_SDK%\examples\periodic_sensor.c" libdeadline_lens.a -o periodic_sensor || goto :failure
qcc -Vgcc_ntox86_64 -std=gnu11 -Wall -Wextra -Werror -O2 -I"%DL_SDK%" "%DL_SDK%\examples\ipc_control.c" libdeadline_lens.a -o ipc_control || goto :failure
QCC -Vgcc_ntox86_64_cxx -std=c++17 -Wall -Wextra -Werror -O2 -I"%DL_SDK%" -c "%DL_SDK%\examples\cpp_check.cc" -o cpp_check.o || goto :failure
qcc -Vgcc_ntox86_64 cpp_check.o libdeadline_lens.a -o cpp_check || goto :failure
mkifs "%QNX_LAB_ROOT%\vm\sdk-examples.build" sdk-examples.ifs || goto :failure
popd
exit /b 0
