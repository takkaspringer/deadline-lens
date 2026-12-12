# Optional M5StickC PLUS2 input controller

The board-target build passed on Windows with PlatformIO espressif32 6.7.0, Arduino ESP32 2.0.16, Xtensa GCC 8.4.0, M5Unified 0.2.29 and M5GFX 0.3.1. The initial build exceeded the default 1,310,720-byte application partition. The packaged `min_spiffs.csv` layout gives a 1,966,080-byte application partition. The successful build used 1,353,457 bytes of flash and 43,704 bytes of reported RAM. The PLUS2 has 8 MB physical flash; this build uses the vendor’s compatible `m5stick-c` board configuration. [M5Stack hardware and PlatformIO settings](https://docs.m5stack.com/en/core/StickC-Plus2)

## Build and owner-only device test

1. With no board connected, run `pio run -d firmware -e stickc-plus2`. In the local release, the verified `firmware.bin`, `bootloader.bin` and `partitions.bin` are also supplied with SHA-256 values.
2. Before replacing firmware, identify the target and back up any existing game firmware and settings using the board owner’s normal workflow. The custom partition layout can replace existing partitions. Use the compiled firmware only if you accept that change.
3. After the owner chooses to upload, connect just this board, identify its COM port, and run `pio run -d firmware -e stickc-plus2 -t upload --upload-port COMn` with the confirmed port. This command writes the build and its partition table. Do not copy disconnected devices’ port numbers.
4. Pair `Deadline Lens Baton` only on the intended PC. Leave it stationary through calibration. Hold A to arm after a secure connection. Follow the screen for player and battery status. Tap A or make a gentle swing, and use B to switch player; switching disarms the controller. Confirm exactly one A/L press per action in a neutral text field before opening the game.
5. Test stationary noise, gentle swings, cooldown, disconnect/reconnect and both player assignments. Record the board and test results separately from QNX and browser tests.

Physical validation is pending. The keyboard and screen controls cover the complete submission workflow.

## Owner checklist for preserving an existing game image

The manufacturer specifies 8 MB physical flash for the StickC PLUS2. The compatible PlatformIO board definition reports 4 MB, and the verified `min_spiffs.csv` build changed the application partition within that layout. The old device layout is unknown. A complete backup must match the physical flash detected on that exact board. A raw dump can include credentials or pairing state. Keep it private and never place it in the public repository.

1. Disconnect other boards. Connect the PLUS2 and identify its COM port by unplugging/replugging it. Close the serial monitor. Use the existing official esptool from the PlatformIO toolchain. The following examples use esptool v4 underscore command names. Replace `COMn` with the verified port.
2. Read `flash_id` first. Confirm the reported chip and size. For the verified 8 MB size, read `0x800000` bytes from offset `0x0`. Store this backup outside the project publication directory. Check the exact byte length and SHA-256. If the board reports another size or protected flash, stop and resolve that before writing.

```powershell
python -m esptool --chip esp32 --port COMn flash_id
python -m esptool --chip esp32 --port COMn read_flash 0x0 0x800000 saved-game-full-flash.bin
Get-FileHash -Algorithm SHA256 -LiteralPath saved-game-full-flash.bin
```

3. Test the Deadline Lens build only after confirming that a usable backup or the original game installer exists. To restore an unprotected board, verify the backup hash again, confirm it is the same board, then write the complete original image at offset 0. The original partition table is part of the full image. Avoid forcing writes past flash protection. If readback can be safely performed, compare it with the private backup before powering the original game. Restore success needs a device reboot and actual play test by the owner.

```powershell
python -m esptool --chip esp32 --port COMn write_flash 0x000000 saved-game-full-flash.bin
```

These steps describe the owner’s future test. [Espressif esptool v4](https://docs.espressif.com/projects/esptool/en/release-v4/esp32/esptool/basic-commands.html) · [M5Stack StickC PLUS2](https://docs.m5stack.com/en/core/StickC-Plus2)
