import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ModalPortal from './ModalPortal';

describe('ModalPortal', () => {
  it('renders nothing on initial/server render', () => {
    const html = renderToStaticMarkup(createElement(ModalPortal, null, createElement('div', null, 'x')));
    expect(html).toBe('');
  });
});
