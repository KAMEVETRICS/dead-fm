"use client";

import React, { useRef, useState } from "react";

interface RotaryKnobProps {
  label: string;
  readout: string;
  value: number;
  min: number;
  max: number;
  step: number;
  size?: "lg" | "sm";
  continuous?: boolean;
  active?: boolean;
  onChange: (next: number) => void;
  onPress?: () => void;
  pressHint?: string;
}

export function RotaryKnob({
  label,
  readout,
  value,
  min,
  max,
  step,
  size = "lg",
  continuous = false,
  active = false,
  onChange,
  onPress,
  pressHint,
}: RotaryKnobProps) {
  const dragRef = useRef<{
    startY: number;
    startX: number;
    startVal: number;
    moved: boolean;
  } | null>(null);
  const [dragging, setDragging] = useState(false);

  const clampAndRound = (raw: number) => {
    const clamped = Math.min(max, Math.max(min, raw));
    const snapped = Math.round(clamped / step) * step;
    return Number(snapped.toFixed(2));
  };

  // Angle mapping: bounded knobs sweep -135deg to +135deg; continuous tuning knob spins freely
  const ratio = (value - min) / (max - min || 1);
  const angleDeg = continuous ? ((value - min) / step) * 14 : -135 + ratio * 270;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startY: e.clientY,
      startX: e.clientX,
      startVal: value,
      moved: false,
    };
    setDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dy = dragRef.current.startY - e.clientY;
    const dx = e.clientX - dragRef.current.startX;
    const deltaPx = dy + dx * 0.65;
    if (Math.abs(deltaPx) > 4) {
      dragRef.current.moved = true;
    }
    const pxPerStep = continuous ? 10 : size === "lg" ? 10 : 14;
    const steps = Math.round(deltaPx / pxPerStep);
    const next = clampAndRound(dragRef.current.startVal + steps * step);
    if (next !== value) {
      onChange(next);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const wasClick = !dragRef.current.moved;
    dragRef.current = null;
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // noop
    }
    if (wasClick && onPress) {
      onPress();
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const dir = e.deltaY < 0 ? 1 : -1;
    const next = clampAndRound(value + dir * step);
    if (next !== value) {
      onChange(next);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowUp" || e.key === "ArrowRight") {
      e.preventDefault();
      onChange(clampAndRound(value + step));
    } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
      e.preventDefault();
      onChange(clampAndRound(value - step));
    } else if ((e.key === "Enter" || e.key === " ") && onPress) {
      e.preventDefault();
      onPress();
    }
  };

  return (
    <div className={`knob-unit size-${size} ${dragging ? "is-dragging" : ""}`}>
      <div className="knob-label-top">{label}</div>
      <div
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={readout}
        title={pressHint ? `${label}: drag/scroll to adjust · click to ${pressHint}` : `${label}: drag or scroll to adjust`}
        className={`knob-well size-${size} ${active ? "is-active" : ""}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
        onKeyDown={handleKeyDown}
      >
        <div className="knob-ring" />
        <div
          className="knob-cap"
          style={{ transform: `rotate(${angleDeg}deg)` }}
        >
          <span className="knob-notch" />
          <span className="knob-cap-center" />
        </div>
      </div>
      <div className="knob-readout">{readout}</div>
    </div>
  );
}
