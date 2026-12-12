import { getViteConfig } from 'astro/config';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { createContext } from 'astro/middleware';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { createViteServer, type Vite } from 'vitest/node';
import type { Event } from '../types/event';

const site = 'https://example.test';
const netlifyCache = 'Netlify-CDN-Cache-Control';
const browserCache = 'private, max-age=300, stale-while-revalidate=60';
const events = vi.fn();
const books = vi.fn();
const eventBySlug = vi.fn<(slug: string) => Promise<Event | null>>();
const topics = vi.fn();
const topicBySlug = vi.fn();
let server: Awaited<ReturnType<typeof createViteServer>>;

beforeAll(async () => {
  const configure = getViteConfig({
    // Compile the Astro routes without opening a listening socket.
    server: { middlewareMode: true, ws: false, watch: null },
    plugins: [
      {
        name: 'mock-sanity-reads',
        transform(_, id) {
          if (id.endsWith('/src/lib/sanity.ts')) {
            return `export let getEvents, getBooks, getEventBySlug, getTopics, getTopicBySlug;
            export function setReads(events, books, eventBySlug, topics, topicBySlug) {
              getEvents = events; getBooks = books; getEventBySlug = eventBySlug;
              getTopics = topics; getTopicBySlug = topicBySlug;
            }`;
          }
        },
      },
    ],
    define: {
      'import.meta.env.PUBLIC_POSTHOG_KEY': 'undefined',
    },
  });
  // Astro and Vitest use different Vite majors, so their config types differ.
  const config = (await configure({
    command: 'serve',
    mode: 'test',
  })) as Vite.InlineConfig;
  server = await createViteServer({ ...config, configFile: false });
  const sanity = await server.ssrLoadModule('/src/lib/sanity.ts');
  sanity.setReads(events, books, eventBySlug, topics, topicBySlug);
});

afterAll(() => server?.close());
beforeEach(() => {
  events.mockReset().mockResolvedValue({ future: [], past: [] });
  books.mockReset().mockResolvedValue([]);
  eventBySlug.mockReset().mockResolvedValue(null);
  topics.mockReset().mockResolvedValue([]);
  topicBySlug.mockReset().mockResolvedValue(null);
});

async function renderPage(path = '/'): Promise<Response> {
  const [, section, slug] = path.match(/^\/(events|topics)\/([^/]+)\/?$/) ?? [];
  const listingPage =
    path === '/'
      ? 'index'
      : /^\/topics\/?$/.test(path)
        ? 'topics/index'
        : 'past-events';
  const page = await server.ssrLoadModule(
    slug
      ? `/src/pages/${section}/[slug].astro`
      : `/src/pages/${listingPage}.astro`
  );
  const { onRequest } = await server.ssrLoadModule('/src/middleware.ts');
  const container = await AstroContainer.create({
    astroConfig: { site },
    streaming: true,
  });
  const { default: vueRenderer } = await server.ssrLoadModule(
    '@astrojs/vue/server.js'
  );
  container.addServerRenderer({ name: '@astrojs/vue', renderer: vueRenderer });
  container.addClientRenderer({
    name: '@astrojs/vue',
    entrypoint: '@astrojs/vue/client.js',
  });
  if (slug) {
    const { default: notFound } = await server.ssrLoadModule(
      '/src/pages/not-found.astro'
    );
    container.insertPageRoute('/not-found', notFound);
  }
  const request = new Request(new URL(path, site));
  const params = slug ? { slug } : undefined;
  const context = createContext({ request, params, defaultLocale: '' });
  return onRequest(context, () =>
    container.renderToResponse(page.default, {
      request,
      params,
      locals: context.locals,
      partial: false,
    })
  );
}

describe('Homepage CDN caching', () => {
  const event = {
    _id: 'upcoming-event',
    title: 'Fixture accessibility conference',
    type: 'conference',
    dateStart: '2099-01-10',
  } satisfies Event;

  it.each([
    { listing: 'populated', future: [event], expectedText: event.title },
    {
      listing: 'empty',
      future: [],
      expectedText: 'There are no upcoming events to display.',
    },
  ])(
    'opts $listing successful listings into shared caching without making the browser cache public',
    async ({ future, expectedText }) => {
      events.mockResolvedValue({ future, past: [] });

      const response = await renderPage();

      expect(response.status).toBe(200);
      expect(response.headers.get(netlifyCache)).toBe('public, s-maxage=60');
      expect(response.headers.get('Cache-Control')).toBe(browserCache);
      expect(await response.text()).toContain(expectedText);
    }
  );

  it.each([
    ['events', events],
    ['books', books],
  ] as const)(
    'renders an uncacheable 200 fallback when Sanity %s fail',
    async (_, read) => {
      read.mockRejectedValue(new Error('Sanity unavailable'));

      const response = await renderPage();

      expect(response.status).toBe(200);
      expect(response.headers.get(netlifyCache)).toBeNull();
      expect(response.headers.get('Cache-Control')).toBe('private, no-store');
      expect(await response.text()).toContain(
        'Unable to load upcoming events.'
      );
    }
  );
});

describe('Past Events CDN caching', () => {
  const event = {
    _id: 'past-event',
    title: 'Fixture past accessibility conference',
    type: 'conference',
    dateStart: '2025-01-10',
  } satisfies Event;

  it.each([
    { path: '/past-events', past: [event], expectedText: event.title },
    {
      path: '/past-events/',
      past: [],
      expectedText: 'There are no past events to display.',
    },
  ])(
    'caches $path at the edge but keeps browser caching private',
    async ({ path, past, expectedText }) => {
      events.mockResolvedValue({ future: [], past });

      const response = await renderPage(path);

      expect(response.status).toBe(200);
      expect(response.headers.get(netlifyCache)).toBe('public, s-maxage=60');
      expect(response.headers.get('Cache-Control')).toBe(browserCache);
      expect(await response.text()).toContain(expectedText);
    }
  );

  it.each(Object.entries({ events, books }))(
    'does not cache the 200 fallback when the Sanity %s read fails',
    async (_, read) => {
      read.mockRejectedValue(new Error('Sanity unavailable'));

      const response = await renderPage('/past-events');

      expect(response.status).toBe(200);
      expect(response.headers.get(netlifyCache)).toBeNull();
      expect(response.headers.get('Cache-Control')).toBe('private, no-store');
      expect(await response.text()).toContain('Unable to load past events.');
    }
  );
});

describe('Event detail CDN caching', () => {
  it('caches found event HTML at the edge but keeps browser caching private', async () => {
    const event = {
      _id: 'detail-event',
      title: 'Fixture event detail conference',
      type: 'conference',
      dateStart: '2099-01-10',
    } satisfies Event;
    eventBySlug.mockResolvedValue(event);

    const response = await renderPage('/events/detail-event');

    expect(eventBySlug).toHaveBeenCalledExactlyOnceWith('detail-event');
    expect(response.status).toBe(200);
    expect(await response.text()).toMatch(
      /<h1\b[^>]*>Fixture event detail conference<\/h1>/
    );
    expect(response.headers.get('Cache-Control')).toBe(browserCache);
    expect(response.headers.get(netlifyCache)).toBe('public, s-maxage=60');
  });

  it('renders the actual 404 page for an unknown slug without CDN caching', async () => {
    const response = await renderPage('/events/missing-event');

    expect(eventBySlug).toHaveBeenCalledExactlyOnceWith('missing-event');
    expect(response.status).toBe(404);
    expect(response.headers.get(netlifyCache)).toBeNull();
    expect(await response.text()).toContain('<h1>Page not found</h1>');
  });

  it('propagates a Sanity lookup failure without returning a cacheable response', async () => {
    const error = new Error('Sanity unavailable');
    eventBySlug.mockRejectedValue(error);

    await expect(renderPage('/events/detail-event')).rejects.toBe(error);
  });
});

describe('Topic CDN caching', () => {
  const topic = {
    _id: 'topic',
    name: 'Fixture topic',
    slug: { current: 'fixture-topic' },
    description: 'Fixture topic description',
  };

  it.each(['/topics', '/topics/'])(
    'caches %s at the edge but keeps browser caching private',
    async (path) => {
      topics.mockResolvedValue([{ ...topic, eventCount: 0 }]);

      const response = await renderPage(path);

      expect(response.status).toBe(200);
      expect(response.headers.get(netlifyCache)).toBe('public, s-maxage=60');
      expect(response.headers.get('Cache-Control')).toBe(browserCache);
      expect(topics).toHaveBeenCalledOnce();
      expect(await response.text()).toContain(topic.name);
    }
  );

  it('caches found topic HTML at the edge but keeps browser caching private', async () => {
    topicBySlug.mockResolvedValue({ ...topic, events: [] });

    const response = await renderPage('/topics/fixture-topic');

    expect(topicBySlug).toHaveBeenCalledExactlyOnceWith('fixture-topic');
    expect(response.status).toBe(200);
    expect(response.headers.get(netlifyCache)).toBe('public, s-maxage=60');
    expect(response.headers.get('Cache-Control')).toBe(browserCache);
    expect(await response.text()).toMatch(/<h1\b[^>]*>Fixture topic<\/h1>/);
  });

  it('renders the actual 404 page for an unknown topic without CDN caching', async () => {
    const response = await renderPage('/topics/missing-topic');

    expect(topicBySlug).toHaveBeenCalledExactlyOnceWith('missing-topic');
    expect(response.status).toBe(404);
    expect(response.headers.get(netlifyCache)).toBeNull();
    expect(await response.text()).toContain('<h1>Page not found</h1>');
  });
});
