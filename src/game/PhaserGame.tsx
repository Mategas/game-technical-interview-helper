import { useEffect, useRef } from 'react';
import type Phaser from 'phaser';
import { fitGame, startGame } from './main';

interface Props {
  /** When false the viewport collapses and the game loop sleeps to save CPU. */
  visible: boolean;
  onReady?: (game: Phaser.Game) => void;
}

/**
 * Mounts one Phaser game for the lifetime of the app. Re-creating WebGL contexts on every
 * screen change leaks contexts, so we keep it alive and just sleep/wake the loop.
 */
export function PhaserGame({ visible, onReady }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Phaser.Game | null>(null);

  useEffect(() => {
    if (!containerRef.current || gameRef.current) return;
    const game = startGame(containerRef.current);
    gameRef.current = game;
    onReady?.(game);
    return () => {
      game.destroy(true);
      gameRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Follow the banner's size: phones turned sideways, windows resized, the banner shown again.
  useEffect(() => {
    const parent = containerRef.current;
    if (!parent || typeof ResizeObserver === 'undefined') return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (gameRef.current) fitGame(gameRef.current, parent);
      }, 120);
    });
    observer.observe(parent);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    const game = gameRef.current;
    if (!game || !game.loop) return;
    if (visible) {
      game.loop.wake();
      game.scale.refresh();
    } else {
      game.loop.sleep();
    }
  }, [visible]);

  return (
    <div
      ref={containerRef}
      className={`viewport ${visible ? '' : 'viewport--hidden'}`}
      data-testid="phaser-viewport"
      aria-hidden="true"
    />
  );
}
