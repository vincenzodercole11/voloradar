import { onRequestGet as searchHandler } from '../functions/api/search.js';
import { onRequestGet as hotelsHandler } from '../functions/api/hotels.js';
import { onRequestGet as activitiesHandler } from '../functions/api/activities.js';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS' && url.pathname.startsWith('/api/')) {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type'
        }
      });
    }

    if (url.pathname === '/api/search') {
      return searchHandler({ request, env, ctx });
    }
    if (url.pathname === '/api/hotels') {
      return hotelsHandler({ request, env, ctx });
    }
    if (url.pathname === '/api/activities') {
      return activitiesHandler({ request, env, ctx });
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not Found', { status: 404 });
  }
};
