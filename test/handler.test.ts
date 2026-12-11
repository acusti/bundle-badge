import { describe, expect, it } from 'vitest';
import { handleRequest } from '../src/handler.ts';
import { fakeEnv } from './helpers.ts';

const context = {
    waitUntil() {
        // the tests await results directly
    },
};
const get = (env: ReturnType<typeof fakeEnv>['env'], path: string) =>
    handleRequest(new Request(`https://badge.test${path}`), env, context);

describe('handleRequest', () => {
    it('serves a size badge, cached for a day when the version is pinned', async () => {
        const { env } = fakeEnv({ 'a@1.0.0': { size: 2048 } });
        const response = await get(env, '/min/a/1.0.0');
        expect(response.headers.get('content-type')).toContain('image/svg+xml');
        expect(response.headers.get('cache-control')).toBe('public, max-age=86400');
        expect(await response.text()).toContain('min: 2.00 KB');
    });

    it('shows the gzipped size for minzip', async () => {
        const { env } = fakeEnv({ 'a@1.0.0': { size: 2048 } });
        expect(await (await get(env, '/minzip/a/1.0.0')).text()).toContain(
            'minzip: 1.00 KB',
        );
    });

    it('re-checks the latest version every few minutes', async () => {
        const { env } = fakeEnv({ 'a@latest': { size: 10 } });
        const response = await get(env, '/minzip/a');
        expect(response.headers.get('cache-control')).toBe('public, max-age=300');
    });

    it('answers a failure with a badge, not an error', async () => {
        const { env } = fakeEnv({});
        const response = await get(env, '/minzip/missing/1.0.0');
        expect(response.status).toBe(200);
        expect(await response.text()).toContain('unable to compute size');
    });

    it('asks to try again when the service is too busy to measure', async () => {
        const { env } = fakeEnv({ 'a@1.0.0': { size: 10 } }, async () => false);
        const response = await get(env, '/minzip/a/1.0.0');
        expect(await response.text()).toContain('try again shortly');
        expect(response.headers.get('cache-control')).toBe('public, max-age=30');
    });

    it('explains itself at / and 404s unknown routes', async () => {
        const { env } = fakeEnv({});
        expect((await get(env, '/')).status).toBe(200);
        expect((await get(env, '/nope')).status).toBe(404);
    });

    it('applies theme query params to size badges', async () => {
        const { env } = fakeEnv({ 'a@1.0.0': { size: 2048 } });
        const response = await get(
            env,
            '/minzip/a/1.0.0?style=bauhaus&color=magenta&font=mono&label=size',
        );
        const svg = await response.text();
        expect(svg).toContain('aria-label="size: 1.00 KB"');
        expect(svg).toContain('>SIZE</text>');
        expect(svg).toContain('fill="#ff0090"');
        expect(svg).toContain('ui-monospace');
        expect(svg).toContain('stroke="#141414" stroke-width="2"');
    });

    it('keeps style and font on unavailable badges while forcing slate for the value half', async () => {
        const { env } = fakeEnv({});
        const response = await get(
            env,
            '/minzip/missing/1.0.0?style=bauhaus&color=yellow&font=mono',
        );
        const svg = await response.text();
        expect(svg).toContain('unable to compute size');
        expect(svg).toContain('fill="#64748b"');
        expect(svg).not.toContain('fill="#ffe600"');
        expect(svg).toContain('ui-monospace');
        expect(svg).toContain('stroke="#141414" stroke-width="2"');
    });

    it('falls back to default colors cleanly when given prototype-chain color names', async () => {
        const { env } = fakeEnv({ 'a@1.0.0': { size: 2048 } });
        const response = await get(
            env,
            '/minzip/a/1.0.0?color=constructor&labelColor=__proto__',
        );
        expect(response.status).toBe(200);
        const svg = await response.text();
        expect(svg).toContain('fill="#0a0a0a"');
        expect(svg).toContain('fill="#b16eff"');
    });
});

describe('package page', () => {
    it('shows both sizes, the version and a link to npm', async () => {
        const { env } = fakeEnv({ 'a@1.0.0': { size: 2048 }, 'a@1.1.0': { size: 4096 } });
        const response = await get(env, '/package/a/1.0.0');
        expect(response.headers.get('content-type')).toContain('text/html');
        const html = await response.text();
        expect(html).toContain('2.00 KB');
        expect(html).toContain('1.00 KB');
        expect(html).toContain('https://npmx.dev/package/a/v/1.0.0');
        expect(html).toContain('href="/package/a/1.1.0"');
    });
});
