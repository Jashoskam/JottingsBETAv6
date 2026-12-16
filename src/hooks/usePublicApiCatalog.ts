import { useCallback, useEffect, useState } from 'react';
import type { PublicApiCatalogSnapshot } from '../types';

export type RealtimeStreamState = 'connecting' | 'live' | 'reconnecting';

const EMPTY_SNAPSHOT: PublicApiCatalogSnapshot = {
  apiVersion: '1.0.0',
  status: 'operational',
  rateLimitPerMinute: 120,
  publishedCount: 0,
  collectionCounts: {
    blog: 0,
    research: 0,
    'case-study': 0,
    changelog: 0,
  },
  activeApiKeysCount: 0,
  totalApiRequests: 0,
  latestKeys: [],
  latestPosts: [],
  lastEvent: {
    type: 'snapshot',
    label: 'Connecting to JottingLabs API v1',
    timestamp: new Date().toISOString(),
  },
};

export function usePublicApiCatalog() {
  const [catalog, setCatalog] = useState<PublicApiCatalogSnapshot>(EMPTY_SNAPSHOT);
  const [streamState, setStreamState] = useState<RealtimeStreamState>('connecting');
  const [isLoaded, setIsLoaded] = useState(false);
  const [eventSeq, setEventSeq] = useState(0);

  const refreshSnapshot = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/public-catalog', {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return;
      const data = (await res.json()) as PublicApiCatalogSnapshot;
      setCatalog(data);
      setIsLoaded(true);
    } catch {
      // SSE stream or next reconnect will reconcile cleanly
    }
  }, []);

  useEffect(() => {
    let active = true;
    let source: EventSource | null = null;
    let reconnectTimer: number | null = null;

    // Zero-latency initial HTTP snapshot
    refreshSnapshot();

    const connect = () => {
      if (!active || typeof window === 'undefined' || typeof EventSource === 'undefined') {
        return;
      }

      try {
        source = new EventSource('/api/v1/stream');

        source.onopen = () => {
          if (!active) return;
          setStreamState('live');
        };

        source.addEventListener('catalog', (evt: MessageEvent) => {
          if (!active) return;
          try {
            const parsed = JSON.parse(evt.data) as PublicApiCatalogSnapshot;
            setCatalog(parsed);
            setIsLoaded(true);
            setStreamState('live');
            if (parsed.lastEvent && parsed.lastEvent.type !== 'snapshot') {
              setEventSeq((n) => n + 1);
            }
          } catch {
            // Ignore malformed frame
          }
        });

        source.onerror = () => {
          if (!active) return;
          setStreamState('reconnecting');
          source?.close();
          source = null;
          if (reconnectTimer) window.clearTimeout(reconnectTimer);
          reconnectTimer = window.setTimeout(() => {
            if (active) {
              refreshSnapshot();
              connect();
            }
          }, 3000);
        };
      } catch {
        setStreamState('reconnecting');
      }
    };

    connect();

    return () => {
      active = false;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      source?.close();
    };
  }, [refreshSnapshot]);

  return {
    catalog,
    streamState,
    isLoaded,
    eventSeq,
    refreshSnapshot,
  };
}
