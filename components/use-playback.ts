"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** One player for the whole screen, so two voices never overlap. */
export function usePlayback() {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const run = useRef(0);

  const stop = useCallback(() => {
    run.current += 1;
    audio.current?.pause();
    setPlaying(null);
  }, []);

  /** Resolves when the clip ends, or false when it was stopped. Rejects when the browser cannot play it. */
  const play = useCallback((id: string, source: string): Promise<boolean> => {
    const player = (audio.current ??= new Audio());
    const mine = (run.current += 1);
    setPlaying(id);
    return new Promise<boolean>((resolve, reject) => {
      const settle = (finish: () => void) => {
        player.onended = player.onerror = player.onpause = null;
        if (run.current === mine) setPlaying(null);
        finish();
      };
      player.onended = () => settle(() => resolve(true));
      player.onerror = () => settle(() => reject(new Error("The audio could not be played.")));
      player.src = source;
      player.play().then(
        () => {
          player.onpause = () => {
            if (!player.ended) settle(() => resolve(false));
          };
        },
        (error: unknown) => settle(() => (run.current === mine ? reject(error as Error) : resolve(false))),
      );
    });
  }, []);

  useEffect(() => () => audio.current?.pause(), []);

  return { playing, play, stop };
}
