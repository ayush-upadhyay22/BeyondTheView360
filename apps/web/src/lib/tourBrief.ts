/** Turns a plain-language property description into a tour title and walk order. */

export interface TourPlan {
  title: string;
  rooms: string[];
  brief: string;
  tips: string[];
}

const PENDING_BRIEF_KEY = 'btv:pending-brief';
const PLAN_PREFIX = 'btv:tour-plan:';

const ROOM_WORDS = [
  'master bedroom',
  'guest bedroom',
  'kids bedroom',
  'powder room',
  'living room',
  'drawing room',
  'dining room',
  'family room',
  'pooja room',
  'store room',
  'entrance',
  'foyer',
  'lobby',
  'hall',
  'living',
  'drawing',
  'dining',
  'kitchen',
  'bedroom',
  'bathroom',
  'toilet',
  'balcony',
  'terrace',
  'garden',
  'lawn',
  'pool',
  'parking',
  'garage',
  'office',
  'study',
  'stairs',
  'staircase',
  'corridor',
  'passage',
  'utility',
  'laundry',
  'store',
  'puja',
  'pooja',
];

const PROPERTY_WORDS = [
  'row house',
  'apartment',
  'penthouse',
  'bungalow',
  'villa',
  'flat',
  'loft',
  'office',
  'shop',
  'hotel',
  'house',
  'home',
];

const DEFAULT_ROOMS: Record<string, string[]> = {
  'row house': ['Entrance', 'Hall', 'Kitchen', 'Bedroom', 'Garden'],
  villa: ['Entrance', 'Hall', 'Dining', 'Kitchen', 'Master bedroom', 'Garden'],
  apartment: ['Entrance', 'Living room', 'Kitchen', 'Bedroom', 'Balcony'],
  flat: ['Entrance', 'Living room', 'Kitchen', 'Bedroom', 'Balcony'],
  office: ['Reception', 'Meeting room', 'Workspace'],
  default: ['Entrance', 'Hall', 'Kitchen', 'Bedroom'],
};

function titleCase(value: string): string {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

function tidyRoom(value: string): string {
  return titleCase(
    value
      .replace(/^\d+[).:-]?\s*/, '')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );
}

function uniqueRooms(rooms: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const room of rooms) {
    const tidy = tidyRoom(room);
    if (!tidy) continue;
    const key = tidy.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tidy);
  }
  return out.slice(0, 16);
}

function detectProperty(text: string): string | null {
  const lower = text.toLowerCase();
  return PROPERTY_WORDS.find((word) => lower.includes(word)) ?? null;
}

function detectSize(text: string): string | null {
  const bhk = text.match(/\b(\d+)\s*bhk\b/i);
  if (bhk) return `${bhk[1]}BHK`;
  const plot = text.match(/\b(\d+)\s*[x×]\s*(\d+)\b/i);
  if (plot) return `${plot[1]}×${plot[2]}`;
  return null;
}

function roomsFromList(text: string): string[] {
  const chunks = text
    .replace(/^[^:]{3,48}:\s*/, '')
    .split(/\n+|→|->|,|;|\bthen\b|\band then\b|\bafter that\b|\band\b|\bto\b/i)
    .map((part) => part.replace(/^(walk|start|from|through|to|visit)\b/gi, '').trim())
    .filter((part) => part.length > 1 && part.length < 40);
  const rooms = chunks.filter((part) =>
    ROOM_WORDS.some((word) => part.toLowerCase().includes(word)),
  );
  return uniqueRooms(rooms);
}

function roomsFromScan(text: string): string[] {
  const lower = text.toLowerCase();
  const hits: { index: number; label: string }[] = [];
  for (const word of ROOM_WORDS) {
    let from = 0;
    while (from < lower.length) {
      const index = lower.indexOf(word, from);
      if (index < 0) break;
      const before = index === 0 ? ' ' : lower[index - 1]!;
      const after = lower[index + word.length] ?? ' ';
      if (!/[a-z]/.test(before) && !/[a-z]/.test(after)) {
        hits.push({ index, label: word });
      }
      from = index + word.length;
    }
  }
  hits.sort((a, b) => a.index - b.index || b.label.length - a.label.length);
  const rooms: string[] = [];
  let coveredUntil = -1;
  for (const hit of hits) {
    if (hit.index < coveredUntil) continue;
    rooms.push(hit.label);
    coveredUntil = hit.index + hit.label.length;
  }
  return uniqueRooms(rooms);
}

function draftTitle(text: string, property: string | null, size: string | null): string {
  const named = text.match(/(?:called|named|title[d]?)\s+[“"']?([^“"'\n.]{3,60})/i);
  if (named?.[1]) return named[1].trim().slice(0, 120);
  const labeled = text.match(/^([^:]{3,48}):\s+/);
  if (labeled?.[1]) return labeled[1].trim().slice(0, 120);
  const first = text.split(/[\n.]/)[0]?.trim() ?? '';
  if (
    first.length >= 3 &&
    first.length <= 48 &&
    !ROOM_WORDS.some((word) => first.toLowerCase() === word)
  ) {
    return first.slice(0, 120);
  }
  const bits = [size, property ? titleCase(property) : 'Tour'].filter(Boolean);
  return bits.join(' ').slice(0, 120);
}

/** Read a free-text brief and propose a tour title plus the rooms to photograph. */
export function parseTourBrief(brief: string): TourPlan {
  const text = brief.replace(/\s+/g, ' ').trim();
  const property = detectProperty(text);
  const size = detectSize(text);
  const listed = roomsFromList(text);
  const scanned = roomsFromScan(text);
  const rooms =
    scanned.length >= 2
      ? scanned
      : listed.length >= 2
        ? listed
        : DEFAULT_ROOMS[property ?? 'default']!;
  const tips = [
    'Photograph each room from the middle, with the camera at eye level.',
    'Shoot in walk order so the tour links itself: entrance first, then the next room.',
    'Stand in doorways for a moment so visitors can see where to walk next.',
  ];
  if (rooms.some((room) => /garden|pool|terrace|balcony/i.test(room))) {
    tips.push('Outdoor rooms look best in even daylight, without harsh midday sun.');
  }
  return {
    title: draftTitle(text, property, size) || 'Untitled tour',
    rooms,
    brief: text,
    tips,
  };
}

/** "01-hall.jpg" or "living room 01" -> "Hall" / "Living room 01". */
export function tidySceneName(name: string): string {
  const cleaned = name
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/^\d+\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
  return titleCase(cleaned).slice(0, 120) || 'Untitled scene';
}

export function savePendingBrief(brief: string): void {
  try {
    sessionStorage.setItem(PENDING_BRIEF_KEY, brief);
  } catch {
    // Private mode can block storage; the signup page still works without the draft.
  }
}

export function readPendingBrief(): string {
  try {
    return sessionStorage.getItem(PENDING_BRIEF_KEY) ?? '';
  } catch {
    return '';
  }
}

export function clearPendingBrief(): void {
  try {
    sessionStorage.removeItem(PENDING_BRIEF_KEY);
  } catch {
    // Ignore storage failures.
  }
}

export function saveTourPlan(tourId: string, plan: TourPlan): void {
  try {
    sessionStorage.setItem(PLAN_PREFIX + tourId, JSON.stringify(plan));
  } catch {
    // The editor still works without the shot list.
  }
}

export function readTourPlan(tourId: string): TourPlan | null {
  try {
    const raw = sessionStorage.getItem(PLAN_PREFIX + tourId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TourPlan;
    if (!parsed?.title || !Array.isArray(parsed.rooms)) return null;
    return parsed;
  } catch {
    return null;
  }
}
