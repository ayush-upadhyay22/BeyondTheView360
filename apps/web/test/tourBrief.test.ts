import { describe, expect, it } from 'vitest';
import { parseTourBrief, tidySceneName } from '../src/lib/tourBrief';

describe('parseTourBrief', () => {
  it('reads a row-house walk from a short description', () => {
    const plan = parseTourBrief(
      '20x50 row house, walk from entrance to hall, kitchen, bedroom and garden',
    );
    expect(plan.title.toLowerCase()).toContain('row house');
    expect(plan.rooms).toEqual(['Entrance', 'Hall', 'Kitchen', 'Bedroom', 'Garden']);
  });

  it('keeps a named villa and its rooms in order', () => {
    const plan = parseTourBrief('Neema villa: hall, dining, kitchen, master bedroom');
    expect(plan.title).toBe('Neema villa');
    expect(plan.rooms).toEqual(['Hall', 'Dining', 'Kitchen', 'Master Bedroom']);
  });

  it('falls back to a sensible room list when the brief is vague', () => {
    const plan = parseTourBrief('A quiet apartment for rent');
    expect(plan.rooms[0]).toBe('Entrance');
    expect(plan.rooms).toContain('Kitchen');
  });
});

describe('tidySceneName', () => {
  it('turns camera file names into room names', () => {
    expect(tidySceneName('01-hall.jpg')).toBe('Hall');
    expect(tidySceneName('living-room_01.jpg')).toBe('Living Room 01');
  });
});
