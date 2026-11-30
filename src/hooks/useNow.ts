/**
 * The current time, refreshed on an interval (default: every minute)
 */

import { useEffect, useState } from 'react';

const ONE_MINUTE_MS = 60_000;

export function useNow(intervalMs: number = ONE_MINUTE_MS): Date {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);

  return now;
}
