import { describe, expect, it } from 'vitest';
import { addTourEvents } from './tourEvents';

describe('addTourEvents', () => {
  it('names the events after the tour and the step, and the last step "last-step"', () => {
    const steps = addTourEvents('demo', [{}, {}, {}]);
    expect(steps.map((step) => step.data.event)).toEqual(['tour-demo-step-1', 'tour-demo-step-2', 'tour-demo-last-step']);
  });

  it('names the only step of a tour "last-step"', () => {
    expect(addTourEvents('demo', [{}])[0].data.event).toBe('tour-demo-last-step');
  });

  it('keeps the other options of the steps, and does not change them', () => {
    const advanceWhen = () => true;
    const steps = [{ element: '#a', popover: { title: 'A' }, data: { advanceWhen } }, { element: '#b' }];
    const withEvents = addTourEvents('demo', steps);
    expect(withEvents[0]).toEqual({ element: '#a', popover: { title: 'A' }, data: { advanceWhen, event: 'tour-demo-step-1' } });
    expect(steps[0].data).toEqual({ advanceWhen });
    expect(steps[1].data).toBeUndefined();
  });
});
