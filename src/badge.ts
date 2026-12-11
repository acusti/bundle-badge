// Draws size badges as inline SVG without a canvas (Workers have none). The
// default style mirrors npmx.dev’s `size` badge (two flat halves, near-black
// label and purple value); `style=bauhaus` switches to square corners, a heavy
// black border/divider, uppercase label and geometric/mono type.

export const COLORS = {
    black: '#000000',
    cyan: '#35c3ed',
    ink: '#141414',
    magenta: '#ff0090',
    purple: '#b16eff',
    slate: '#64748b',
    white: '#ffffff',
    yellow: '#ffe600',
} as const;

export type BadgeFont = 'geometric' | 'mono' | 'sans';
export type BadgeStyle = 'bauhaus' | 'default';

export type BadgeOptions = {
    color?: string;
    font?: BadgeFont;
    label?: string;
    labelColor?: string;
    radius?: number;
    style?: BadgeStyle;
};

const DEFAULT_LABEL_COLOR = '#0a0a0a';

// Wide-gamut versions of known colors, for P3 displays. The hex value in
// COLORS is the sRGB fallback for renderers that don’t read `oklch()`.
const WIDE_GAMUT: Record<string, string> = {
    [COLORS.cyan]: 'oklch(76.2% 0.18 222.8)',
    [COLORS.magenta]: 'oklch(65% 0.292 357.5)',
    [COLORS.purple]: 'oklch(68% 55% 301)',
    [COLORS.yellow]: 'oklch(91.7% 0.217 101.4)',
};

const FONT_STACKS: Record<BadgeFont, string> = {
    geometric: 'Futura, "Century Gothic", system-ui, sans-serif',
    mono: 'ui-monospace, "SF Mono", Menlo, monospace',
    sans: 'system-ui, sans-serif',
};

const FONT_SIZE = 11;
const PADDING = 12;
const MIN_TEXT_WIDTH = 40;
const MAX_LABEL_LENGTH = 32;
const MAX_RADIUS = 12;

const HEX_COLOR_RE = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;
const INTEGER_RE = /^\d+$/;

/**
 * Normalizes a color query param (named color or 3/6-digit hex, with or
 * without `#`) to a lowercase `#rrggbb` hex string, or returns undefined if
 * invalid.
 */
export function parseColor(input: string | null | undefined): string | undefined {
    if (input == null) return undefined;
    const trimmed = input.trim().toLowerCase();
    if (trimmed === '') return undefined;
    if (Object.hasOwn(COLORS, trimmed)) {
        return COLORS[trimmed as keyof typeof COLORS];
    }
    const match = HEX_COLOR_RE.exec(trimmed);
    if (!match) return undefined;
    const hex = match[1];
    if (hex.length === 3) {
        return `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`;
    }
    return `#${hex}`;
}

/** Parses query parameters from a badge request URL into validated options. */
export function parseBadgeOptions(searchParams: URLSearchParams): BadgeOptions {
    const options: BadgeOptions = {};

    const rawStyle = searchParams.get('style')?.trim().toLowerCase();
    if (rawStyle === 'bauhaus' || rawStyle === 'default') {
        options.style = rawStyle;
    }

    const rawFont = searchParams.get('font')?.trim().toLowerCase();
    if (rawFont === 'geometric' || rawFont === 'mono' || rawFont === 'sans') {
        options.font = rawFont;
    }

    const color = parseColor(searchParams.get('color'));
    if (color != null) options.color = color;

    const labelColor = parseColor(searchParams.get('labelColor'));
    if (labelColor != null) options.labelColor = labelColor;

    const rawRadius = searchParams.get('radius')?.trim();
    if (rawRadius != null && INTEGER_RE.test(rawRadius)) {
        const parsed = Number(rawRadius);
        if (parsed >= 0 && parsed <= MAX_RADIUS) options.radius = parsed;
    }

    const rawLabel = searchParams.get('label');
    if (rawLabel != null) {
        const sanitized = Array.from(rawLabel)
            .filter((char) => {
                const code = char.codePointAt(0)!;
                return code >= 0x20 && code !== 0x7f && (code < 0xd800 || code > 0xdfff);
            })
            .join('')
            .trim();
        if (sanitized !== '') {
            options.label = Array.from(sanitized).slice(0, MAX_LABEL_LENGTH).join('');
        }
    }

    return options;
}

// Widths in px at 11px for sans-serif fallbacks, by class of character. Close
// enough to center the text; the padding absorbs the difference.
function charWidth(char: string, font: BadgeFont): number {
    if (font === 'mono') return 6.7;
    if ("il.,:;|!'`".includes(char)) return 3.2;
    if (' fjrt()[]-'.includes(char)) return 4;
    if ('mwMW'.includes(char)) return 9.4;
    if (/[A-Z]/.test(char)) return 7.6;
    if (/[0-9]/.test(char)) return 6.7;
    return 6;
}

const textWidth = (text: string, font: BadgeFont, extraPerChar = 0) =>
    Math.ceil(
        Array.from(text).reduce(
            (sum, char) => sum + charWidth(char, font) + extraPerChar,
            0,
        ),
    );

const escapeXml = (text: string) =>
    text.replace(/[<>&"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** Black or white, whichever reads better on `background` (WCAG contrast). */
export function textColorOn(background: string): '#000000' | '#ffffff' {
    const [red, green, blue] = [1, 3, 5].map((start) => {
        const channel = parseInt(background.slice(start, start + 2), 16) / 255;
        return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    return (luminance + 0.05) / 0.05 >= 1.05 / (luminance + 0.05) ? '#000000' : '#ffffff';
}

/** Formats like npmx: 1024-based units, labelled KB and MB. */
export function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export function renderBadge(
    label: string,
    value: string,
    colorOrOptions: string | BadgeOptions = COLORS.purple,
): string {
    const options: BadgeOptions =
        typeof colorOrOptions === 'string' ? { color: colorOrOptions } : colorOrOptions;

    const style: BadgeStyle = options.style ?? 'default';
    const isBauhaus = style === 'bauhaus';
    const font: BadgeFont = options.font ?? (isBauhaus ? 'geometric' : 'sans');
    const badgeLabel = options.label ?? label;
    const displayLabel = isBauhaus ? badgeLabel.toUpperCase() : badgeLabel;
    const labelBg = options.labelColor ?? (isBauhaus ? COLORS.ink : DEFAULT_LABEL_COLOR);
    const valueBg = options.color ?? COLORS.purple;
    const radius = options.radius ?? (isBauhaus ? 0 : 3);
    const height = isBauhaus ? 24 : 20;
    const textY = isBauhaus ? 16 : 14;
    const pad = isBauhaus ? 16 : PADDING;
    const labelTracking = isBauhaus ? 0.9 : 0;

    const labelWidth =
        Math.max(MIN_TEXT_WIDTH, textWidth(displayLabel, font, labelTracking)) + pad;
    const valueWidth = Math.max(MIN_TEXT_WIDTH, textWidth(value, font)) + pad;
    const width = labelWidth + valueWidth;

    const labelWide = WIDE_GAMUT[labelBg];
    const labelStyle = labelWide ? ` style="fill:${labelWide}"` : '';
    const valueWide = WIDE_GAMUT[valueBg];
    const valueStyle = valueWide ? ` style="fill:${valueWide}"` : '';

    const labelTextColor = textColorOn(labelBg);
    const valueTextColor = textColorOn(valueBg);
    const title = escapeXml(`${badgeLabel}: ${value}`);
    const fontFamily = escapeXml(FONT_STACKS[font]);

    const clipDefs =
        radius > 0
            ? `  <clipPath id="r">\n    <rect width="${width}" height="${height}" rx="${radius}" fill="#fff"/>\n  </clipPath>\n`
            : '';
    const groupOpen = radius > 0 ? '  <g clip-path="url(#r)">' : '  <g>';

    const borderRadiusAttr = radius > 0 ? ` rx="${Math.max(0, radius - 1)}"` : '';
    const bauhausRules = isBauhaus
        ? `  <rect x="1" y="1" width="${width - 2}" height="${height - 2}"${borderRadiusAttr} fill="none" stroke="${COLORS.ink}" stroke-width="2"/>\n  <line x1="${labelWidth}" y1="0" x2="${labelWidth}" y2="${height}" stroke="${COLORS.ink}" stroke-width="2"/>\n`
        : '';

    const labelAttrs = isBauhaus ? ' font-weight="700" letter-spacing="0.08em"' : '';
    const valueAttrs = isBauhaus ? ' font-weight="700"' : '';

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" role="img" aria-label="${title}">
  <title>${title}</title>
${clipDefs}${groupOpen}
    <rect width="${labelWidth}" height="${height}" fill="${labelBg}"${labelStyle}/>
    <rect x="${labelWidth}" width="${valueWidth}" height="${height}" fill="${valueBg}"${valueStyle}/>
  </g>
${bauhausRules}  <g style="pointer-events:none;user-select:none;-webkit-user-select:none" text-anchor="middle" font-family="${fontFamily}" font-size="${FONT_SIZE}">
    <text x="${labelWidth / 2}" y="${textY}" fill="${labelTextColor}"${labelAttrs}>${escapeXml(displayLabel)}</text>
    <text x="${labelWidth + valueWidth / 2}" y="${textY}" fill="${valueTextColor}"${valueAttrs}>${escapeXml(value)}</text>
  </g>
</svg>
`;
}
