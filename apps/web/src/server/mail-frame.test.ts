// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { BRAND } from '../lib/brand';
import {
  button,
  closing,
  escapeHtml,
  fallbackLink,
  heading,
  lead,
  mailFrame,
} from './mail-frame';

describe('mailFrame', () => {
  it('wraps the body in the brand header and a white card', () => {
    const html = mailFrame(['<p>one</p>', '<p>two</p>']);
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain(`>${BRAND}</span>`);
    expect(html).toContain('background:#006a44');
    expect(html).toContain('<p>one</p>\n<p>two</p>');
  });
});

describe('escapeHtml', () => {
  it('never lets text open a tag or leave an attribute', () => {
    expect(escapeHtml(`<a href="x">&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;',
    );
  });
});

describe('the parts', () => {
  it('escape what they are given', () => {
    for (const part of [heading, lead, closing, fallbackLink]) {
      expect(part('<b>')).toContain('&lt;b&gt;');
    }
  });

  it('makes a button of a link, escaping its label and address', () => {
    const html = button('<Go>', 'https://a/b?x=1&y="2"');
    expect(html).toContain('href="https://a/b?x=1&amp;y=&quot;2&quot;"');
    expect(html).toContain('>&lt;Go&gt;</a>');
  });
});
