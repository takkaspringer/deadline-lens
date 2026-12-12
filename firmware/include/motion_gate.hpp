#pragma once
#include <cmath>
#include <cstdint>

class MotionGate {
 public:
  void reset() { *this = MotionGate(); }
  bool ready() const { return rest_ >= 35; }

  bool update(uint32_t now, float ax, float ay, float az, float gx, float gy, float gz) {
    const float gravity = std::sqrt(ax * ax + ay * ay + az * az);
    const float turn = std::sqrt(gx * gx + gy * gy + gz * gz);
    if (!std::isfinite(gravity) || !std::isfinite(turn)) return false;
    if (!ready()) {
      if (gravity < .85f || gravity > 1.15f || turn > 25.f) {
        rest_ = 0; gravity_ = 1.f;
      } else {
        gravity_ += (gravity - gravity_) / ++rest_;
      }
      return false;
    }
    accel_ += .45f * (std::abs(gravity - gravity_) - accel_);
    gyro_ += .45f * (turn - gyro_);
    if (!armed_) {
      if (now - lastHit_ >= 620 && accel_ <= .075f && gyro_ <= 38.f) armed_ = true;
      return false;
    }
    rise_ = accel_ >= .14f && gyro_ >= 62.f ? rise_ + 1 : 0;
    if (rise_ < 2) return false;
    rise_ = 0; armed_ = false; lastHit_ = now;
    return true;
  }

 private:
  float gravity_ = 1.f, accel_ = 0.f, gyro_ = 0.f;
  uint32_t lastHit_ = 0;
  unsigned rest_ = 0, rise_ = 0;
  bool armed_ = true;
};
