import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StepUpDialogView, StepUpDialogViewProps } from './StepUpDialog';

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
