import {
  WC_TOAST_DURATION,
  WC_TOAST_DURATION_WITH_ACTION,
  WcToastQueue,
} from './toast-queue';

describe('WcToastQueue (04 FB-03)', () => {
  let now = 0;
  const clock = () => now;

  beforeEach(() => {
    vi.useFakeTimers();
    now = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const advance = (ms: number) => {
    now += ms;
    vi.advanceTimersByTime(ms);
  };

  it('shows one toast at a time and queues the rest FIFO', () => {
    const q = new WcToastQueue(undefined, clock);
    q.push({ message: 'One' });
    q.push({ message: 'Two' });
    q.push({ message: 'Three' });
    expect(q.current?.message).toBe('One');
    expect(q.queue.map((t) => t.message)).toEqual(['Two', 'Three']);
  });

  it('lasts 6 s without an action and 10 s with Undo', () => {
    expect(WcToastQueue.durationOf({ message: 'x' })).toBe(WC_TOAST_DURATION);
    expect(WcToastQueue.durationOf({ message: 'x', undo: () => undefined })).toBe(WC_TOAST_DURATION_WITH_ACTION);
    expect(WcToastQueue.durationOf({ message: 'x', action: { label: 'View', run: () => undefined } })).toBe(10000);

    const q = new WcToastQueue(undefined, clock);
    q.push({ message: 'Saved' });
    q.push({ message: 'Archived', undo: () => undefined });
    advance(5999);
    expect(q.current?.message).toBe('Saved');
    advance(1);
    expect(q.current?.message).toBe('Archived');
    advance(9999);
    expect(q.current?.message).toBe('Archived');
    advance(1);
    expect(q.current).toBeNull();
  });

  it('collapses a fourth queued toast into an "n updates" summary', () => {
    const q = new WcToastQueue(undefined, clock);
    ['1', '2', '3', '4', '5'].forEach((m) => q.push({ message: m }));
    expect(q.current?.message).toBe('1');
    expect(q.queue).toHaveLength(1);
    expect(q.queue[0].collapsedCount).toBe(4);
    expect(q.queue[0].message).toBe('4 updates — View in notifications');
    q.push({ message: '6' });
    expect(q.queue[0].message).toBe('5 updates — View in notifications');
  });

  it('pauses while hovered or focused and resumes with the remaining time', () => {
    const q = new WcToastQueue(undefined, clock);
    q.push({ message: 'Saved' });
    advance(4000);
    q.pause();
    expect(q.isPaused()).toBe(true);
    advance(60000);
    expect(q.current?.message).toBe('Saved');
    q.resume();
    advance(1999);
    expect(q.current?.message).toBe('Saved');
    advance(1);
    expect(q.current).toBeNull();
  });

  it('dismisses on demand and notifies listeners', () => {
    const changes = vi.fn();
    const q = new WcToastQueue(changes, clock);
    const a = q.push({ message: 'A' });
    const b = q.push({ message: 'B' });
    q.dismiss(b.id);
    expect(q.queue).toHaveLength(0);
    q.dismiss(a.id);
    expect(q.current).toBeNull();
    expect(changes).toHaveBeenCalled();
  });
});
