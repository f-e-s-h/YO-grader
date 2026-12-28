import { useEffect, useState } from 'react';
import { dayStart } from '@domain/practiceQueue';

/**
 * The start of the current day (local time, ms). The app often stays open overnight, so it is checked again when the
 * tab gets focus and once a minute; the page renders again only when the day changes.
 */
export function useToday(): number {
  const [today, setToday] = useState(() => dayStart(Date.now()));
  useEffect(() => {
    const check = () => setToday(dayStart(Date.now()));
    const timer = window.setInterval(check, 60_000);
    window.addEventListener('focus', check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', check);
    };
  }, []);
  return today;
}
