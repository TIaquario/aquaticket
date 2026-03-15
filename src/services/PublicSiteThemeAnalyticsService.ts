import fs from 'fs/promises';
import path from 'path';

type ThemeEventType =
  | 'hero_cta_primary_click'
  | 'hero_cta_secondary_click'
  | 'ticket_add_to_cart'
  | 'checkout_start'
  | 'purchase_completed';

interface ThemeEventRecord {
  eventType: ThemeEventType | string;
  variantId: string;
  at: string;
}

interface ThemeAnalyticsStore {
  events: ThemeEventRecord[];
}

const ANALYTICS_PATH = path.join(process.cwd(), 'runtime', 'public-site-theme-analytics.json');
const MAX_EVENTS = 5000;

const readStore = async (): Promise<ThemeAnalyticsStore> => {
  try {
    const raw = await fs.readFile(ANALYTICS_PATH, 'utf8');
    const parsed = JSON.parse(raw) as ThemeAnalyticsStore;
    if (!parsed || !Array.isArray(parsed.events)) return { events: [] };
    return parsed;
  } catch {
    return { events: [] };
  }
};

const writeStore = async (store: ThemeAnalyticsStore): Promise<void> => {
  await fs.mkdir(path.dirname(ANALYTICS_PATH), { recursive: true });
  await fs.writeFile(ANALYTICS_PATH, JSON.stringify(store, null, 2), 'utf8');
};

export class PublicSiteThemeAnalyticsService {
  static async track(eventType: string, variantId: string): Promise<void> {
    const safeEvent = String(eventType || '').trim();
    const safeVariant = String(variantId || '').trim() || 'control';
    if (!safeEvent) return;
    const store = await readStore();
    store.events.push({
      eventType: safeEvent,
      variantId: safeVariant,
      at: new Date().toISOString(),
    });
    if (store.events.length > MAX_EVENTS) {
      store.events = store.events.slice(-MAX_EVENTS);
    }
    await writeStore(store);
  }

  static async summary(days = 30): Promise<{
    byVariant: Array<{ variantId: string; events: Record<string, number> }>;
    totalEvents: number;
  }> {
    const store = await readStore();
    const minDate = new Date();
    minDate.setDate(minDate.getDate() - Math.max(1, days));
    const filtered = store.events.filter((ev) => new Date(ev.at) >= minDate);
    const map = new Map<string, Record<string, number>>();
    for (const ev of filtered) {
      const key = ev.variantId || 'control';
      const current = map.get(key) || {};
      current[ev.eventType] = (current[ev.eventType] || 0) + 1;
      map.set(key, current);
    }
    return {
      byVariant: Array.from(map.entries()).map(([variantId, events]) => ({ variantId, events })),
      totalEvents: filtered.length,
    };
  }
}

