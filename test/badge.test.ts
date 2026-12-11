import { describe, expect, it } from 'vitest';
import {
    COLORS,
    formatBytes,
    parseBadgeOptions,
    parseColor,
    renderBadge,
    textColorOn,
} from '../src/badge.ts';

describe('formatBytes', () => {
    it('matches npmx’s 1024-based KB with two decimals', () => {
        expect(formatBytes(43663)).toBe('42.64 KB');
        expect(formatBytes(512)).toBe('512 B');
        expect(formatBytes(3 * 1024 * 1024)).toBe('3.00 MB');
    });
});

describe('textColorOn', () => {
    it('picks the same text colors as npmx’s badges', () => {
        expect(textColorOn(COLORS.purple)).toBe('#000000');
        expect(textColorOn('#3b82f6')).toBe('#000000');
        expect(textColorOn('#0a0a0a')).toBe('#ffffff');
        expect(textColorOn(COLORS.slate)).toBe('#ffffff');
    });
});

describe('renderBadge', () => {
    it('draws the npmx layout with its label and size colors', () => {
        const svg = renderBadge('minzip', '12.13 KB');
        expect(svg).toContain('aria-label="minzip: 12.13 KB"');
        expect(svg).toContain('fill="#0a0a0a"');
        expect(svg).toContain('fill="#b16eff"');
        expect(svg).toContain('height="20"');
        expect(svg).toContain('rx="3"');
    });

    it('sizes the halves to the text and keeps the label at least 52px wide', () => {
        const short = renderBadge('v', '1');
        expect(short).toContain('width="104"');
        expect(renderBadge('minzip', 'a much longer value than that')).not.toContain(
            'width="104"',
        );
    });

    it('escapes markup in text', () => {
        expect(renderBadge('a<b', '"&"')).not.toMatch(/a<b|"&"/);
    });
});

describe('renderBadge text', () => {
    it('can’t be selected or hit, so a link around the badge works everywhere', () => {
        const svg = renderBadge('minzip', '1 KB');
        expect(svg).toContain('pointer-events:none');
        expect(svg).toContain('user-select:none');
    });
});

describe('renderBadge value color', () => {
    it('adds the wide-gamut purple over an sRGB fallback', () => {
        const svg = renderBadge('minzip', '1 KB');
        expect(svg).toContain(`fill="${COLORS.purple}" style="fill:oklch(68% 55% 301)"`);
        expect(svg).toContain('fill="#000000"');
    });

    it('leaves other colors alone', () => {
        expect(renderBadge('minzip', 'nope', COLORS.slate)).not.toContain('oklch');
    });

    it('supports wide-gamut Bauhaus process colors', () => {
        const svg = renderBadge('minzip', '2.10 KB', { color: COLORS.magenta });
        expect(svg).toContain('fill="#ff0090" style="fill:oklch(65% 0.292 357.5)"');
    });
});

describe('parseColor', () => {
    it('accepts 3- and 6-digit hex with or without #, and named colors', () => {
        expect(parseColor('ff0090')).toBe('#ff0090');
        expect(parseColor('#FF0090')).toBe('#ff0090');
        expect(parseColor('f09')).toBe('#ff0099');
        expect(parseColor('cyan')).toBe(COLORS.cyan);
        expect(parseColor('YELLOW')).toBe(COLORS.yellow);
    });

    it('rejects invalid, prototype-chain, or unsafe color strings', () => {
        expect(parseColor('')).toBeUndefined();
        expect(parseColor('red')).toBeUndefined();
        expect(parseColor('#12345')).toBeUndefined();
        expect(parseColor('constructor')).toBeUndefined();
        expect(parseColor('__proto__')).toBeUndefined();
        expect(parseColor('toString')).toBeUndefined();
        expect(parseColor('ff0090" onload="alert(1)')).toBeUndefined();
        expect(parseColor('url(javascript:alert(1))')).toBeUndefined();
    });
});

describe('parseBadgeOptions', () => {
    it('parses valid style, font, color, labelColor, radius and label', () => {
        const params = new URLSearchParams(
            'style=bauhaus&font=mono&color=magenta&labelColor=141414&radius=0&label=gzip',
        );
        expect(parseBadgeOptions(params)).toEqual({
            color: COLORS.magenta,
            font: 'mono',
            label: 'gzip',
            labelColor: COLORS.ink,
            radius: 0,
            style: 'bauhaus',
        });
    });

    it('ignores unknown or out-of-range values and caps label length', () => {
        const params = new URLSearchParams({
            color: 'not-a-color',
            font: 'comic-sans',
            label: 'x'.repeat(50),
            labelColor: 'nope',
            radius: '999',
            style: 'retro',
        });
        expect(parseBadgeOptions(params)).toEqual({
            label: 'x'.repeat(32),
        });
    });

    it('ignores negative or non-integer radius values', () => {
        expect(parseBadgeOptions(new URLSearchParams('radius=-2'))).toEqual({});
        expect(parseBadgeOptions(new URLSearchParams('radius=2.5'))).toEqual({});
        expect(parseBadgeOptions(new URLSearchParams('radius=3px'))).toEqual({});
    });

    it('strips control characters, ignores empty labels, and truncates by code points', () => {
        expect(
            parseBadgeOptions(new URLSearchParams({ label: 'a\x00b\nc\td\x7fe' })),
        ).toEqual({
            label: 'abcde',
        });
        expect(parseBadgeOptions(new URLSearchParams({ label: ' \x00\n\t ' }))).toEqual(
            {},
        );
        // 31 ASCII chars + 1 astral emoji = 32 code points (would split surrogate pair with .slice(0, 32))
        const label = `${'a'.repeat(31)}🎉extra`;
        const parsed = parseBadgeOptions(new URLSearchParams({ label })).label;
        expect(parsed).toBe(`${'a'.repeat(31)}🎉`);
        expect(Array.from(parsed ?? '')).toHaveLength(32);
    });
});

describe('bauhaus style and theme options', () => {
    it('draws square corners, heavy border/divider, uppercase label and geometric font', () => {
        const svg = renderBadge('minzip', '4.20 KB', {
            color: COLORS.yellow,
            style: 'bauhaus',
        });
        expect(svg).toContain('height="24"');
        expect(svg).not.toContain('clipPath');
        expect(svg).toContain('stroke="#141414" stroke-width="2"');
        expect(svg).toContain('Futura');
        expect(svg).toContain('>MINZIP</text>');
        expect(svg).toContain('fill="#ffe600" style="fill:oklch(91.7% 0.217 101.4)"');
        // black text on yellow passes WCAG contrast
        expect(svg).toContain('fill="#000000" font-weight="700">4.20 KB</text>');
    });

    it('supports monospace font and custom labelColor with automatic contrast', () => {
        const svg = renderBadge('minzip', '1.00 KB', {
            color: COLORS.ink,
            font: 'mono',
            labelColor: COLORS.white,
            radius: 0,
        });
        expect(svg).toContain('ui-monospace');
        expect(svg).toContain('fill="#ffffff"');
        expect(svg).toContain('fill="#000000">minzip</text>');
        expect(svg).toContain('fill="#ffffff">1.00 KB</text>');
    });

    it('rounds the bauhaus border to match a non-zero radius', () => {
        const svg = renderBadge('minzip', '4.20 KB', {
            radius: 6,
            style: 'bauhaus',
        });
        expect(svg).toContain('rx="6"');
        expect(svg).toContain('rx="5" fill="none" stroke="#141414" stroke-width="2"');
    });

    it('honors options.label when passed directly to renderBadge', () => {
        const svg = renderBadge('minzip', '1.00 KB', { label: 'gzip' });
        expect(svg).toContain('aria-label="gzip: 1.00 KB"');
        expect(svg).toContain('>gzip</text>');
    });
});
