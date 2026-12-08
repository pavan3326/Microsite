import { MockRouter } from './mock-router';
import { MockHandler } from './mock-types';

const h = (method: MockHandler['method'], path: string): MockHandler => ({ method, path, handle: () => path });

describe('MockRouter', () => {
  const router = new MockRouter([
    h('GET', '/api/uk/v1/queues/:queue/items'),
    h('GET', '/api/uk/v1/queues/summary'),
    h('GET', '/api/uk/v1/queues/items/:itemId'),
    h('POST', '/api/uk/v1/queues/:queue/items/:itemId/actions/snooze'),
    h('GET', '/api/uk/v1/queues/:queue'),
  ]);

  it('extracts path params', () => {
    const m = router.match('POST', '/api/uk/v1/queues/tax/items/QI-0020/actions/snooze');
    expect(m?.params).toEqual({ queue: 'tax', itemId: 'QI-0020' });
  });

  it('prefers a static segment over a parameter in the same position', () => {
    expect(router.match('GET', '/api/uk/v1/queues/summary')?.handler.path).toBe('/api/uk/v1/queues/summary');
    expect(router.match('GET', '/api/uk/v1/queues/items/QI-1')?.handler.path).toBe('/api/uk/v1/queues/items/:itemId');
    expect(router.match('GET', '/api/uk/v1/queues/reviews')?.handler.path).toBe('/api/uk/v1/queues/:queue');
  });

  it('matches on method and segment count', () => {
    expect(router.match('DELETE', '/api/uk/v1/queues/summary')).toBeNull();
    expect(router.match('GET', '/api/uk/v1/queues/reviews/items/extra')).toBeNull();
  });

  it('decodes encoded parameters', () => {
    expect(router.match('GET', '/api/uk/v1/queues/items/QI%2F9')?.params['itemId']).toBe('QI/9');
  });

  it('reports allowed methods for a known path', () => {
    expect(router.allowedMethods('/api/uk/v1/queues/tax/items/QI-1/actions/snooze')).toEqual(['POST']);
  });
});
