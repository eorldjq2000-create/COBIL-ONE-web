import { describe, it, expect } from 'vitest';
import {
  isDeviceValid,
  findValidDevice,
  rotateOrRegisterDevice,
  recordDeviceFailure,
  revokeDevice,
  revokeAllDevices,
  rotatePasswordDevice,
  type TrustedDevice,
} from './deviceTrust';

describe('deviceTrust pure functions (§9-B 16a)', () => {
  const baseTime = 1_700_000_000_000;
  const DAY_MS = 24 * 3_600_000;
  const ABSOLUTE_180_DAYS = 180 * DAY_MS;
  const IDLE_30_DAYS = 30 * DAY_MS;

  it('validates device based on 180d absolute and 30d idle boundaries (±1)', () => {
    const dev: TrustedDevice = {
      h: 'hash_device_1',
      created_at: baseTime,
      last_used_at: baseTime,
      expires_at: baseTime + ABSOLUTE_180_DAYS,
    };

    // Valid midway
    expect(isDeviceValid(dev, baseTime + 10 * DAY_MS)).toBe(true);

    // Idle boundary: 30 days - 1ms is valid, exactly 30 days is invalid
    expect(isDeviceValid(dev, baseTime + IDLE_30_DAYS - 1)).toBe(true);
    expect(isDeviceValid(dev, baseTime + IDLE_30_DAYS)).toBe(false);

    // Update last_used_at near end of absolute expiry
    const usedLater: TrustedDevice = {
      ...dev,
      last_used_at: baseTime + 175 * DAY_MS,
    };
    // Absolute boundary: 180 days - 1ms is valid, exactly 180 days is invalid
    expect(isDeviceValid(usedLater, baseTime + ABSOLUTE_180_DAYS - 1)).toBe(true);
    expect(isDeviceValid(usedLater, baseTime + ABSOLUTE_180_DAYS)).toBe(false);
    expect(isDeviceValid(usedLater, baseTime + 181 * DAY_MS)).toBe(false);
  });

  it('registers new device and rotates existing device preserving expires_at', () => {
    let devices: TrustedDevice[] = [];

    // New device registration
    const regRes = rotateOrRegisterDevice(devices, null, 'hash_initial', baseTime);
    expect(regRes.isNewDevice).toBe(true);
    expect(regRes.device.expires_at).toBe(baseTime + ABSOLUTE_180_DAYS);
    expect(regRes.device.h).toBe('hash_initial');
    devices = regRes.devices;

    // Login rotation after 10 days
    const rotRes = rotateOrRegisterDevice(devices, 'hash_initial', 'hash_rotated_1', baseTime + 10 * DAY_MS);
    expect(rotRes.isNewDevice).toBe(false);
    expect(rotRes.device.expires_at).toBe(baseTime + ABSOLUTE_180_DAYS); // Crucial: NOT extended
    expect(rotRes.device.last_used_at).toBe(baseTime + 10 * DAY_MS);
    expect(rotRes.device.h).toBe('hash_rotated_1');
    devices = rotRes.devices;

    // Old cookie reuse is treated as new device (hash_initial not found)
    const oldReuseRes = rotateOrRegisterDevice(devices, 'hash_initial', 'hash_brand_new', baseTime + 11 * DAY_MS);
    expect(oldReuseRes.isNewDevice).toBe(true);
  });

  it('limits device list to 5, evicting oldest by last_used_at on 6th', () => {
    let devices: TrustedDevice[] = [];
    for (let i = 1; i <= 5; i++) {
      devices = rotateOrRegisterDevice(devices, null, `hash_${i}`, baseTime + i * 1000).devices;
    }
    expect(devices.length).toBe(5);

    // 6th device added
    const res6 = rotateOrRegisterDevice(devices, null, 'hash_6', baseTime + 6000);
    expect(res6.devices.length).toBe(5);
    // Oldest (hash_1 at baseTime + 1000) was evicted
    expect(findValidDevice(res6.devices, 'hash_1', baseTime + 6000)).toBeNull();
    expect(findValidDevice(res6.devices, 'hash_6', baseTime + 6000)).not.toBeNull();
  });

  it('tracks fail_count and revokes device at 5th failure', () => {
    let devices: TrustedDevice[] = [
      {
        h: 'hash_test_fail',
        created_at: baseTime,
        last_used_at: baseTime,
        expires_at: baseTime + ABSOLUTE_180_DAYS,
      },
    ];

    // Fails 1 to 4
    for (let i = 1; i <= 4; i++) {
      const res = recordDeviceFailure(devices, 'hash_test_fail', baseTime + i * 1000);
      expect(res.revoked).toBe(false);
      devices = res.devices;
      expect(devices[0].fail_count).toBe(i);
    }

    // 5th fail (boundary: 5 fails -> revoked)
    const res5 = recordDeviceFailure(devices, 'hash_test_fail', baseTime + 5000);
    expect(res5.revoked).toBe(true);
    expect(res5.devices.length).toBe(0);
  });

  it('revokes single device, all devices, and handles password rotation', () => {
    const list: TrustedDevice[] = [
      { h: 'd1', created_at: baseTime, last_used_at: baseTime, expires_at: baseTime + ABSOLUTE_180_DAYS },
      { h: 'd2', created_at: baseTime, last_used_at: baseTime, expires_at: baseTime + ABSOLUTE_180_DAYS },
    ];

    // Logout d1
    const afterLogout = revokeDevice(list, 'd1');
    expect(afterLogout.length).toBe(1);
    expect(afterLogout[0].h).toBe('d2');

    // Revoke all
    expect(revokeAllDevices()).toEqual([]);

    // Password rotation: only current device rotated, others 0
    const pwRotated = rotatePasswordDevice(list, 'd1', 'd1_new_hash', baseTime + 5000);
    expect(pwRotated.length).toBe(1);
    expect(pwRotated[0].h).toBe('d1_new_hash');
    expect(pwRotated[0].expires_at).toBe(baseTime + ABSOLUTE_180_DAYS);
  });
});
