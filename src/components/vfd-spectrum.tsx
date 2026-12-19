"use client";

import React, { useEffect, useRef } from "react";
import type { FmAudioEngine } from "@/lib/fm-audio";

interface VfdSpectrumProps {
  audioRef: React.RefObject<FmAudioEngine | null>;
  signalStrength: number;
  isStreaming: boolean;
  isPowered: boolean;
  colorMode: "light" | "dark";
}

const BANDS = 18;

export function VfdSpectrum({
  audioRef,
  signalStrength,
  isStreaming,
  isPowered,
  colorMode,
}: VfdSpectrumProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const smoothRef = useRef<number[]>(new Array<number>(BANDS).fill(0.12));

  useEffect(() => {
    let raf = 0;
    const render = (now: number) => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);

          const live = audioRef.current?.sampleSpectrum(BANDS) ?? null;
          const t = now / 1000;
          const colW = w / BANDS;
          const barW = Math.max(2.5, colW - 4.5);
          const ink = colorMode === "dark" ? "#f4f4f5" : "#18181b";
          const red = "#e51e25";

          for (let b = 0; b < BANDS; b++) {
            let energy = live ? live[b] : 0;

            if (!isPowered || energy < 0.04) {
              if (signalStrength < 0.3) {
                energy = 0.22 + 0.52 * Math.abs(Math.sin(t * 15 + b * 2.3) * Math.cos(t * 9.7 - b));
              } else if (isStreaming) {
                const wave = 0.38 + 0.44 * Math.sin(t * 5.8 - b * 0.42);
                energy = Math.max(energy, Math.min(0.92, Math.abs(wave)));
              } else {
                const shape = Math.exp(-Math.pow((b - BANDS * 0.48) / (BANDS * 0.36), 2));
                energy = Math.max(
                  energy,
                  0.12 + shape * (0.2 + 0.14 * Math.sin(t * 2.4 + b * 0.6))
                );
              }
            }

            const prev = smoothRef.current[b] ?? 0;
            const next = energy > prev ? prev + (energy - prev) * 0.42 : prev * 0.86;
            smoothRef.current[b] = next;

            const barH = Math.max(4, Math.round(next * (h - 6)));
            const x = b * colW + (colW - barW) / 2;
            const y = h - barH;

            ctx.fillStyle = next > 0.68 || (isPowered && b === Math.floor(BANDS / 2)) ? red : ink;
            ctx.globalAlpha = next > 0.68 ? 0.95 : colorMode === "dark" ? 0.28 + next * 0.6 : 0.22 + next * 0.65;
            ctx.beginPath();
            ctx.roundRect(x, y, barW, barH, 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        }
      }
      raf = window.requestAnimationFrame(render);
    };

    raf = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(raf);
  }, [audioRef, signalStrength, isStreaming, isPowered, colorMode]);

  return (
    <canvas
      ref={canvasRef}
      width={156}
      height={34}
      className="radio-spectrum-canvas"
      aria-label="Live FM audio level visualizer"
    />
  );
}
