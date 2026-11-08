// @vitest-environment jsdom
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { StepUpDialog, StepUpDialogView, StepUpDialogViewProps } from './StepUpDialog';
import { operatorRequest, reauthenticateOperator } from '../../lib/auth/operatorClient';
vi.mock('../../lib/auth/operatorClient', () => ({ operatorRequest: vi.fn(), reauthenticateOperator: vi.fn() }));

function createDefaultProps(overrides?: Partial<StepUpDialogViewProps>): StepUpDialogViewProps {
  return {
    open: true,
    stage: 'password',
    busy: false,
    errorText: null,
    onPassword: vi.fn(),
    onSubmitPassword: vi.fn(),
    onCode: vi.fn(),
    onSubmitCode: vi.fn(),
    onCancel: vi.fn(),
    ...overrides,
  };
}

describe('StepUpDialogView static markup tests', () => {
  it('renders empty string when open is false', () => {
    const html = renderToStaticMarkup(<StepUpDialogView {...createDefaultProps({ open: false })} />);
    expect(html).toBe('');
  });

  it('renders password stage with proper inputs, autocomplete, title, and guide text', () => {
    const html = renderToStaticMarkup(<StepUpDialogView {...createDefaultProps({ stage: 'password' })} />);
    expect(html).toContain('보안 확인');
    expect(html).toContain('5분 안에 비밀번호와 2차 인증 코드를 다시 확인해야 합니다.');
    expect(html).toContain('type="password"');
    expect(html.toLowerCase()).toContain('autocomplete="current-password"');
    expect(html.toLowerCase()).not.toContain('autocomplete="one-time-code"');
  });

  it('renders code stage with inputmode numeric and autocomplete one-time-code', () => {
    const html = renderToStaticMarkup(<StepUpDialogView {...createDefaultProps({ stage: 'code' })} />);
    expect(html.toLowerCase()).toContain('inputmode="numeric"');
    expect(html.toLowerCase()).toContain('autocomplete="one-time-code"');
    expect(html.toLowerCase()).not.toContain('autocomplete="current-password"');
  });

  it('renders buttons disabled when busy is true', () => {
    const htmlPassword = renderToStaticMarkup(
      <StepUpDialogView {...createDefaultProps({ stage: 'password', busy: true })} />
    );
    expect(htmlPassword).toContain('disabled=""');

    const htmlCode = renderToStaticMarkup(
      <StepUpDialogView {...createDefaultProps({ stage: 'code', busy: true })} />
    );
    expect(htmlCode).toContain('disabled=""');
  });

  it('renders role="alert" with error text when errorText is provided', () => {
    const sampleError = '비밀번호 재인증에 실패했습니다.';
    const html = renderToStaticMarkup(
      <StepUpDialogView {...createDefaultProps({ errorText: sampleError })} />
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain(sampleError);
  });

  it('does not embed input values with value= in static markup', () => {
    const htmlPassword = renderToStaticMarkup(<StepUpDialogView {...createDefaultProps({ stage: 'password' })} />);
    expect(htmlPassword).not.toContain('value=');

    const htmlCode = renderToStaticMarkup(<StepUpDialogView {...createDefaultProps({ stage: 'code' })} />);
    expect(htmlCode).not.toContain('value=');
  });
});

describe('StepUpDialog actual interaction', () => {
  let root: Root;
  let host: HTMLDivElement;
  let previous: HTMLButtonElement;
  const success = vi.fn();
  const closed = vi.fn();
  function Harness() {
    const [open, setOpen] = useState(true);
    return <StepUpDialog open={open} onSuccess={success} onClose={() => { closed(); setOpen(false); }} />;
  }
  const field = () => document.querySelector<HTMLInputElement>('[role="dialog"] input')!;
  async function change(value: string) {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field(), value);
      field().dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  async function submit() {
    await act(async () => { document.querySelector<HTMLButtonElement>('[role="dialog"] button[type="submit"]')!.click(); });
  }
  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    vi.clearAllMocks();
    vi.mocked(reauthenticateOperator).mockResolvedValue({} as any);
    host = document.createElement('div');
    previous = document.createElement('button');
    document.body.append(previous, host);
    previous.focus();
    root = createRoot(host);
  });
  afterEach(async () => { await act(async () => root.unmount()); host.remove(); previous.remove(); });

  it('retains a failed code, requires a fresh AAL2 time, blocks IME Enter, and restores focus', async () => {
    let fresh = false;
    vi.mocked(operatorRequest).mockImplementation(async () => ({
      factors: [{ id: 'ee68d920-6624-4baf-8608-a3b8fe1425b5' }], aal: 'aal2',
      verifiedAt: Date.now() / 1000 - (fresh ? 0 : 301),
    }) as any);
    await act(async () => root.render(<Harness />));
    expect(document.activeElement).toBe(field());
    const composing = new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, bubbles: true, cancelable: true });
    field().dispatchEvent(composing);
    expect(composing.defaultPrevented).toBe(true);
    expect(reauthenticateOperator).not.toHaveBeenCalled();
    await change('test-password');
    await submit();
    await change('123456');
    await submit();
    expect(success).not.toHaveBeenCalled();
    expect(field().value).toBe('123456');
    expect(field().getAttribute('aria-describedby')).toBe(document.querySelector('[role="alert"]')?.id);
    fresh = true;
    await submit();
    expect(operatorRequest).toHaveBeenCalledWith('/api/admin/mfa/verify', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ factorId: 'ee68d920-6624-4baf-8608-a3b8fe1425b5', code: '123456' }),
    }));
    expect(success).toHaveBeenCalledTimes(1);
    expect(closed).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(previous);
  });

  it('cancels an in-flight password check and ignores its late success', async () => {
    let finish!: (value: any) => void;
    vi.mocked(reauthenticateOperator).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    await act(async () => root.render(<Harness />));
    await change('test-password');
    await submit();
    const signal = vi.mocked(reauthenticateOperator).mock.calls[0][1]!;
    await act(async () => { document.querySelector('[role="dialog"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(signal.aborted).toBe(true);
    await act(async () => finish({}));
    expect(success).not.toHaveBeenCalled();
    expect(operatorRequest).not.toHaveBeenCalled();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(previous);
  });
});
