import { useEffect, useState } from 'react';

interface Options {
  typeSpeed?: number;
  deleteSpeed?: number;
  pauseMs?: number;
  active?: boolean;
}

/** Smooth typewriter placeholder effect that cycles through phrases. */
export function useTypewriter(
  phrases: string[],
  { typeSpeed = 85, deleteSpeed = 45, pauseMs = 1500, active = true }: Options = {},
) {
  const [idx, setIdx] = useState(0);
  const [text, setText] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!active || phrases.length === 0) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setText(phrases[0]);
      return;
    }

    const current = phrases[idx % phrases.length];
    let timeout: number;

    if (!deleting && text === current) {
      timeout = window.setTimeout(() => setDeleting(true), pauseMs);
    } else if (deleting && text === '') {
      setDeleting(false);
      setIdx((i) => (i + 1) % phrases.length);
      return;
    } else {
      const next = deleting
        ? current.slice(0, text.length - 1)
        : current.slice(0, text.length + 1);
      timeout = window.setTimeout(() => setText(next), deleting ? deleteSpeed : typeSpeed);
    }

    return () => window.clearTimeout(timeout);
  }, [active, deleting, deleteSpeed, idx, pauseMs, phrases, text, typeSpeed]);

  return text ? `${text}|` : '';
}
