export interface TrustedDevice {
  h: string;
  created_at: number;
  last_used_at: number;
  expires_at: number;
  fail_count?: number;
}

export interface RotateRegisterResult {
  devices: TrustedDevice[];
  device: TrustedDevice;
  isNewDevice: boolean;
}

export interface DeviceFailureResult {
  devices: TrustedDevice[];
  revoked: boolean;
}

const ABSOLUTE_EXPIRY_MS = 180 * 24 * 3_600_000; // 180 days
const IDLE_EXPIRY_MS = 30 * 24 * 3_600_000; // 30 days
const MAX_DEVICES_COUNT = 5;
const MAX_DEVICE_FAIL_COUNT = 5;

export function isDeviceValid(device: TrustedDevice, nowMs: number): boolean {
  if (nowMs >= device.expires_at) return false;
  if (nowMs - device.last_used_at >= IDLE_EXPIRY_MS) return false;
  return true;
}

export function pruneDevices(devices: TrustedDevice[], nowMs: number): TrustedDevice[] {
  return devices.filter((d) => isDeviceValid(d, nowMs));
}

export function findValidDevice(
  devices: TrustedDevice[],
  deviceHash: string,
  nowMs: number
): TrustedDevice | null {
  for (const d of devices) {
    if (d.h === deviceHash && isDeviceValid(d, nowMs)) {
      return d;
    }
  }
  return null;
}

export function rotateOrRegisterDevice(
  devices: TrustedDevice[],
  oldDeviceHash: string | null | undefined,
  newDeviceHash: string,
  nowMs: number
): RotateRegisterResult {
  const validDevices = pruneDevices(devices, nowMs);
  const existingIdx = oldDeviceHash
    ? validDevices.findIndex((d) => d.h === oldDeviceHash)
    : -1;

  if (existingIdx >= 0) {
    const existing = validDevices[existingIdx];
    const rotated: TrustedDevice = {
      ...existing,
      h: newDeviceHash,
      last_used_at: nowMs,
      fail_count: 0,
    };
    validDevices[existingIdx] = rotated;
    return {
      devices: validDevices,
      device: rotated,
      isNewDevice: false,
    };
  }

  const newDevice: TrustedDevice = {
    h: newDeviceHash,
    created_at: nowMs,
    last_used_at: nowMs,
    expires_at: nowMs + ABSOLUTE_EXPIRY_MS,
    fail_count: 0,
  };

  validDevices.push(newDevice);
  if (validDevices.length > MAX_DEVICES_COUNT) {
    validDevices.sort((a, b) => b.last_used_at - a.last_used_at);
    validDevices.length = MAX_DEVICES_COUNT;
  }

  return {
    devices: validDevices,
    device: newDevice,
    isNewDevice: true,
  };
}

export function recordDeviceFailure(
  devices: TrustedDevice[],
  deviceHash: string,
  nowMs: number
): DeviceFailureResult {
  const validDevices = pruneDevices(devices, nowMs);
  const idx = validDevices.findIndex((d) => d.h === deviceHash);

  if (idx < 0) {
    return { devices: validDevices, revoked: false };
  }

  const dev = validDevices[idx];
  const nextFail = (dev.fail_count ?? 0) + 1;

  if (nextFail >= MAX_DEVICE_FAIL_COUNT) {
    validDevices.splice(idx, 1);
    return { devices: validDevices, revoked: true };
  }

  validDevices[idx] = { ...dev, fail_count: nextFail };
  return { devices: validDevices, revoked: false };
}

export function revokeDevice(devices: TrustedDevice[], deviceHash: string): TrustedDevice[] {
  return devices.filter((d) => d.h !== deviceHash);
}

export function revokeAllDevices(): TrustedDevice[] {
  return [];
}

export function rotatePasswordDevice(
  devices: TrustedDevice[],
  currentDeviceHash: string | null | undefined,
  newDeviceHash: string,
  nowMs: number
): TrustedDevice[] {
  const valid = pruneDevices(devices, nowMs);
  const existing = currentDeviceHash
    ? valid.find((d) => d.h === currentDeviceHash)
    : undefined;

  const targetDevice: TrustedDevice = {
    h: newDeviceHash,
    created_at: existing ? existing.created_at : nowMs,
    last_used_at: nowMs,
    expires_at: existing ? existing.expires_at : nowMs + ABSOLUTE_EXPIRY_MS,
    fail_count: 0,
  };

  return [targetDevice];
}
