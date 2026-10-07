import { describe, expect, it } from 'vitest';
import {
  canTransition,
  getCarrier,
  getOrderNo,
  getShipmentStatus,
  getTracking,
} from './shipmentStatus';

describe('shipmentStatus helpers', () => {
  describe('getShipmentStatus', () => {
    it('status 만 있는 경우 doc.status 반환', () => {
      expect(getShipmentStatus({ status: 'DELIVERED' })).toBe('DELIVERED');
      expect(getShipmentStatus({ status: 'SHIPPED' })).toBe('SHIPPED');
    });

    it('history 만 있는 경우 status_history 마지막 항목의 status 반환', () => {
      const doc = {
        status_history: [
          { status: 'READY', at: new Date() },
          { status: 'PARTIAL_SHIPPED', at: new Date() },
        ],
      };
      expect(getShipmentStatus(doc)).toBe('PARTIAL_SHIPPED');
    });

    it('status와 history 둘 다 있는 경우 status 우선', () => {
      const doc = {
        status: 'SHIPPED',
        status_history: [
          { status: 'READY', at: new Date() },
          { status: 'PARTIAL_SHIPPED', at: new Date() },
        ],
      };
      expect(getShipmentStatus(doc)).toBe('SHIPPED');
    });

    it('둘 다 없으면 READY 반환', () => {
      expect(getShipmentStatus({})).toBe('READY');
      expect(getShipmentStatus(null)).toBe('READY');
      expect(getShipmentStatus(undefined)).toBe('READY');
    });

    it('빈 history인 경우 READY 반환', () => {
      expect(getShipmentStatus({ status_history: [] })).toBe('READY');
    });

    it('알 수 없는 status도 문자열이면 그대로 반환', () => {
      expect(getShipmentStatus({ status: 'CUSTOM_UNKNOWN' })).toBe('CUSTOM_UNKNOWN');
    });
  });

  describe('carrier, tracking, orderNo 폴백', () => {
    it('carrier 폴백 (carrier_name ?? carrier)', () => {
      expect(getCarrier({ carrier_name: 'CJ대한통운', carrier: '한진택배' })).toBe('CJ대한통운');
      expect(getCarrier({ carrier: '한진택배' })).toBe('한진택배');
      expect(getCarrier({})).toBe('');
      expect(getCarrier(null)).toBe('');
    });

    it('tracking 폴백 (tracking_number ?? invoice_no)', () => {
      expect(getTracking({ tracking_number: '1234567890', invoice_no: '9876543210' })).toBe('1234567890');
      expect(getTracking({ invoice_no: '9876543210' })).toBe('9876543210');
      expect(getTracking({})).toBe('');
      expect(getTracking(null)).toBe('');
    });

    it('orderNo 폴백 (sales_order_no ?? order_number)', () => {
      expect(getOrderNo({ sales_order_no: 'SO-2026-001', order_number: 'SO-OLD-002' })).toBe('SO-2026-001');
      expect(getOrderNo({ order_number: 'SO-OLD-002' })).toBe('SO-OLD-002');
      expect(getOrderNo({})).toBe('');
      expect(getOrderNo(null)).toBe('');
    });
  });

  describe('canTransition', () => {
    it('READY 전이 허용 (SHIPPED, PARTIAL_SHIPPED, CANCELED)', () => {
      expect(canTransition('READY', 'SHIPPED')).toBe(true);
      expect(canTransition('READY', 'PARTIAL_SHIPPED')).toBe(true);
      expect(canTransition('READY', 'CANCELED')).toBe(true);
    });

    it('SHIPPED / PARTIAL_SHIPPED -> DELIVERED 전이 허용', () => {
      expect(canTransition('SHIPPED', 'DELIVERED')).toBe(true);
      expect(canTransition('PARTIAL_SHIPPED', 'DELIVERED')).toBe(true);
    });

    it('금지 전이 3종 (DELIVERED->READY, SHIPPED->READY, CANCELED->무엇이든)', () => {
      expect(canTransition('DELIVERED', 'READY')).toBe(false);
      expect(canTransition('SHIPPED', 'READY')).toBe(false);
      expect(canTransition('CANCELED', 'READY')).toBe(false);
      expect(canTransition('CANCELED', 'SHIPPED')).toBe(false);
      expect(canTransition('CANCELED', 'DELIVERED')).toBe(false);
    });
  });
});
