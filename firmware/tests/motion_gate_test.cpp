#include "../include/motion_gate.hpp"
#include <cassert>

int main() {
  MotionGate gate;
  uint32_t now = 0;
  const auto send = [&](float g, float gyro) {
    now += 20;
    return gate.update(now, 0.0f, 0.0f, g, gyro, 0.0f, 0.0f);
  };
  for (int index = 0; index < 45; ++index) assert(!send(1.f + (index % 2) * .03f, 3.f));
  assert(gate.ready());
  for (int index = 0; index < 16; ++index) assert(!send(1.13f, 61.f));
  int hits = 0;
  for (int index = 0; index < 12; ++index) hits += send(1.24f, 93.f);
  assert(hits == 1);
  for (int index = 0; index < 55; ++index) assert(!send(1.5f, 150.f));
  for (int index = 0; index < 40; ++index) assert(!send(1.f, 0.f));
  for (int index = 0; index < 12; ++index) hits += send(1.25f, 100.f);
  assert(hits == 2);
  gate.reset();
  assert(!gate.ready() && !send(1.8f, 200.f));
}
