import { useEffect, useRef, useState } from 'react';
import { Sun } from '../../icons';
import {
  BRIGHTNESS_MAX_POSITION,
  brightnessPctToPosition,
  positionToBrightnessPct,
} from '../../utils/lightSteps';

/**
 * Wide brightness bar for lit lamps and rooms, as in the Hue app: drag (or tap)
 * anywhere on the bar. Moves over the brightness steps and commits once, when
 * the finger is lifted. Meant to sit on a card coloured by the light, so it
 * uses the card's own ink colour.
 *
 * @param {{ value: number, onCommit: (pct: number) => void, ariaLabel: string, size?: 'lg' | 'sm', ink: string }} props
 */
export default function LightLevelSlider({ value, onCommit, ariaLabel, size = 'lg', ink }) {
  const isLarge = size === 'lg';
  const [dragPosition, setDragPosition] = useState(null);
  const pendingRef = useRef(null);
  const position = dragPosition ?? brightnessPctToPosition(value);
  const fill = Math.max(isLarge ? 14 : 18, (position / BRIGHTNESS_MAX_POSITION) * 100);
  const pct = positionToBrightnessPct(position);

  useEffect(() => {
    if (dragPosition === null) pendingRef.current = null;
  }, [dragPosition]);

  const handleInput = (event) => {
    const next = Number(event.target.value);
    pendingRef.current = next;
    setDragPosition(next);
  };

  const commit = () => {
    if (pendingRef.current === null) return;
    const next = positionToBrightnessPct(pendingRef.current);
    pendingRef.current = null;
    setDragPosition(null);
    if (next !== value) onCommit(next);
  };

  return (
    <div
      className={`relative w-full overflow-hidden ${isLarge ? 'h-9 rounded-2xl' : 'h-7 rounded-xl'}`}
      style={{ backgroundColor: `rgba(${ink}, 0.16)` }}
    >
      <div
        aria-hidden="true"
        className={`absolute inset-y-0 left-0 transition-[width] duration-150 ease-out ${isLarge ? 'rounded-2xl' : 'rounded-xl'}`}
        style={{ width: `${fill}%`, backgroundColor: 'rgba(255, 255, 255, 0.55)' }}
      >
        <span
          className={`absolute inset-y-0 right-1.5 my-auto w-1 rounded-full ${isLarge ? 'h-4' : 'h-3'}`}
          style={{ backgroundColor: `rgba(${ink}, 0.45)` }}
        />
      </div>
      <Sun
        aria-hidden="true"
        className={`pointer-events-none absolute top-1/2 -translate-y-1/2 ${isLarge ? 'left-3 h-4 w-4' : 'left-2.5 h-3.5 w-3.5'}`}
        style={{ color: `rgba(${ink}, 0.6)` }}
      />
      <input
        type="range"
        min={0}
        max={BRIGHTNESS_MAX_POSITION}
        step={1}
        value={position}
        aria-label={ariaLabel}
        aria-valuetext={`${pct}%`}
        onChange={handleInput}
        onPointerUp={commit}
        onPointerCancel={commit}
        onTouchEnd={commit}
        onMouseUp={commit}
        onKeyUp={commit}
        onBlur={commit}
        className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
        style={{ touchAction: 'pan-y', WebkitTapHighlightColor: 'transparent' }}
      />
    </div>
  );
}
