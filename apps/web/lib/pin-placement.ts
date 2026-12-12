type Box = {
  x: number;
  y: number;
  w: number;
  h: number;
  pw: number;
  ph: number;
};

// Scale against the rendered page width on both axes. Leave enough context
// around the target for the outline, pin and nearby content.
export function findingZoom(box: Box, width: number, height: number) {
  if (!width || !height || !box.pw || !box.w || !box.h) return 100;
  const fit = Math.min((0.65 * width) / box.w, (0.6 * height) / box.h);
  const percent = ((fit * box.pw) / width) * 100;
  return Math.max(100, Math.min(300, Math.floor(percent / 5) * 5));
}

// Reserve the full touch target, including the invisible area around a pin.
// Prefer another corner of the same element when two findings overlap.
export function pinPlacement(width: number, focus?: Box) {
  const placed: { x: number; y: number }[] = [];
  return ({ x, y, w, h, pw, ph }: Box) => {
    if (!width)
      return { left: `${(100 * (x + w)) / pw}%`, top: `${(100 * y) / ph}%` };
    const scale = width / pw;
    const height = ph * scale;
    const right = (x + w) * scale;
    const top = y * scale;
    const left = x * scale;
    const bottom = (y + h) * scale;
    const candidates = [
      [right, top],
      [left, top],
      [right, bottom],
      [left, bottom],
      [right + 44, top],
      [left - 44, top],
      [right, top - 44],
      [right, bottom + 44],
    ] as const;
    for (const [cx, cy] of candidates) {
      const px = Math.max(22, Math.min(cx, width - 22));
      const py = Math.max(22, Math.min(cy, height - 22));
      // Keep pins off the selected element, especially small controls.
      if (
        focus &&
        px > focus.x * scale - 26 &&
        px < (focus.x + focus.w) * scale + 26 &&
        py > focus.y * scale - 26 &&
        py < (focus.y + focus.h) * scale + 26
      )
        continue;
      if (placed.some((p) => Math.hypot(p.x - px, p.y - py) < 44)) continue;
      placed.push({ x: px, y: py });
      const dx = Math.max(left, Math.min(px, right)) - px;
      const dy = Math.max(top, Math.min(py, bottom)) - py;
      const length = Math.hypot(dx, dy);
      return {
        left: `${(100 * px) / width}%`,
        top: `${(100 * py) / height}%`,
        leader:
          length > 15
            ? { width: length, transform: `rotate(${Math.atan2(dy, dx)}rad)` }
            : null,
      };
    }
    return {
      left: `clamp(22px, ${(100 * (x + w)) / pw}%, 100% - 22px)`,
      top: `clamp(22px, ${(100 * y) / ph}%, 100% - 22px)`,
    };
  };
}
