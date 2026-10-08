import { describe, expect, it } from 'vitest';
import { pickCamera } from './useBarcodeScannerCamera.logic';

describe('useBarcodeScannerCamera.logic - pickCamera', () => {
  it('빈 배열 입력 시 undefined를 반환한다', () => {
    expect(pickCamera([])).toBeUndefined();
  });

  it('배열이 아니거나 null/undefined 입력 시 undefined를 반환한다', () => {
    expect(pickCamera(null)).toBeUndefined();
    expect(pickCamera(undefined)).toBeUndefined();
    expect(pickCamera('cameras')).toBeUndefined();
  });

  it('카메라 객체에 label이 없거나 비어있는 경우 undefined를 반환한다', () => {
    expect(pickCamera([{ id: 'c1' }])).toBeUndefined();
    expect(pickCamera([{ id: 'c1', label: undefined }])).toBeUndefined();
    expect(pickCamera([{ id: 'c1', label: '' }])).toBeUndefined();
  });

  it('후면 키워드가 없는 카메라 목록에서는 undefined를 반환한다', () => {
    const cameras = [
      { id: 'c1', label: 'Front Camera' },
      { id: 'c2', label: 'FaceTime HD Camera' },
    ];
    expect(pickCamera(cameras)).toBeUndefined();
  });

  it('back 키워드가 포함된 카메라를 선택한다 (대소문자 무관)', () => {
    const cameras = [
      { id: 'c1', label: 'Front' },
      { id: 'c2', label: 'Main BACK Camera 0' },
    ];
    const picked = pickCamera(cameras);
    expect(picked).toEqual({ id: 'c2', label: 'Main BACK Camera 0' });
  });

  it('rear 키워드가 포함된 카메라를 선택한다 (대소문자 무관)', () => {
    const cameras = [
      { id: 'c1', label: 'front facing' },
      { id: 'c2', label: 'Rear Facing Camera' },
    ];
    const picked = pickCamera(cameras);
    expect(picked).toEqual({ id: 'c2', label: 'Rear Facing Camera' });
  });
});
