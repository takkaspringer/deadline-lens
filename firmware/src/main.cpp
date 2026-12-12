#include <Arduino.h>
#include <M5Unified.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEHIDDevice.h>
#include <BLESecurity.h>
#include <atomic>
#include "motion_gate.hpp"

namespace {
MotionGate gate;
std::atomic<bool> linked{false}, secured{false}, resetLink{false};
BLECharacteristic* input = nullptr;
BLEHIDDevice* hid = nullptr;
BLEAdvertising* advertising = nullptr;
uint8_t player = 1;
bool outputEnabled = false, keyDown = false;
uint32_t pressAt = 0, sampleAt = 0, drawAt = 0;

uint8_t keyboardMap[] = {
  0x05,0x01, 0x09,0x06, 0xA1,0x01, 0x85,0x01,
  0x05,0x07, 0x19,0xE0, 0x29,0xE7, 0x15,0x00, 0x25,0x01,
  0x75,0x01, 0x95,0x08, 0x81,0x02,
  0x75,0x08, 0x95,0x01, 0x81,0x01,
  0x19,0x00, 0x29,0x65, 0x15,0x00, 0x25,0x65,
  0x75,0x08, 0x95,0x06, 0x81,0x00, 0xC0,
};

class ServerState : public BLEServerCallbacks {
  void onConnect(BLEServer*) override {
    secured = false;
    linked = true;
    resetLink = true;
  }
  void onDisconnect(BLEServer*) override {
    linked = false;
    secured = false;
    resetLink = true;
    advertising->start();
  }
};

class SecurityState : public BLESecurityCallbacks {
  uint32_t onPassKeyRequest() override { return 0; }
  void onPassKeyNotify(uint32_t) override {}
  bool onConfirmPIN(uint32_t) override { return false; }
  bool onSecurityRequest() override { return true; }
  void onAuthenticationComplete(esp_ble_auth_cmpl_t detail) override {
    secured = detail.success;
  }
};

void sendKey(uint8_t usage) {
  uint8_t report[8] = {};
  report[2] = usage;
  input->setValue(report, sizeof(report));
  input->notify();
}

void press(uint32_t now) {
  if (!linked || !secured || !outputEnabled || keyDown || now - pressAt < 130) return;
  sendKey(player == 1 ? 0x04 : 0x0F);
  keyDown = true;
  pressAt = now;
}

void displayStatus() {
  M5.Display.fillScreen(TFT_BLACK);
  M5.Display.setCursor(6, 7);
  M5.Display.setTextColor(TFT_CYAN);
  M5.Display.setTextSize(2);
  M5.Display.println("Deadline Lens");
  M5.Display.setTextColor(TFT_WHITE);
  const int battery = M5.Power.getBatteryLevel();
  M5.Display.printf("P%d   %s\n", player, linked ? "LINK" : "WAIT");
  if (battery >= 0) M5.Display.printf("Battery %d%%\n", battery);
  M5.Display.println(!secured ? "BLE pending" : !outputEnabled ? "Hold A to arm" :
    keyDown ? "INPUT" : gate.ready() ? "READY" : "Keep still");
}

void beginHid() {
  BLEDevice::init("Deadline Lens Baton");
  auto* server = BLEDevice::createServer();
  server->setCallbacks(new ServerState());
  BLEDevice::setSecurityCallbacks(new SecurityState());
  BLEDevice::setEncryptionLevel(ESP_BLE_SEC_ENCRYPT);
  auto* security = new BLESecurity();
  security->setAuthenticationMode(ESP_LE_AUTH_BOND);
  security->setCapability(ESP_IO_CAP_NONE);
  hid = new BLEHIDDevice(server);
  input = hid->inputReport(1);
  hid->manufacturer()->setValue("Deadline Lens");
  hid->pnp(0x01,0xFFFF,0x0001,0x0100);
  hid->hidInfo(0x00,0x02);
  hid->reportMap(keyboardMap,sizeof(keyboardMap));
  hid->startServices();
  advertising = server->getAdvertising();
  advertising->setAppearance(HID_KEYBOARD);
  advertising->addServiceUUID(hid->hidService()->getUUID());
  advertising->start();
}
}  // namespace

void setup() {
  pinMode(4, OUTPUT);  // StickC PLUS2 power hold.
  digitalWrite(4, HIGH);
  auto setup = M5.config();
  M5.begin(setup);
  M5.Display.setRotation(1);
  beginHid();
  displayStatus();
}

void loop() {
  M5.update();
  const uint32_t now = millis();
  if (resetLink.exchange(false)) {
    keyDown = false; outputEnabled = false; gate.reset();
  }
  if (keyDown && now - pressAt >= 36) {
    if (linked && secured) sendKey(0);
    keyDown = false;
  }
  if (M5.BtnB.wasPressed() && !keyDown) {
    player = 3 - player;
    outputEnabled = false;
    gate.reset();
  }
  if (linked && secured && M5.BtnA.wasHold()) {
    outputEnabled = true;
    gate.reset();
  } else if (M5.BtnA.wasClicked()) {
    press(now);
  }
  if (outputEnabled && now - sampleAt >= 20) {
    sampleAt = now;
    float ax, ay, az, gx, gy, gz;
    if (M5.Imu.getAccel(&ax,&ay,&az) && M5.Imu.getGyro(&gx,&gy,&gz) &&
        gate.update(now,ax,ay,az,gx,gy,gz)) press(now);
  }
  if (now - drawAt >= 150) {
    drawAt = now;
    displayStatus();
  }
  delay(2);
}

