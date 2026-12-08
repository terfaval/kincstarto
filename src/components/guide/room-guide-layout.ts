// Pure viewport geometry, shared by local guides. All coordinates are viewport CSS pixels.
export type GuideRect = { left: number; top: number; right: number; bottom: number };
export type GuideSize = { width: number; height: number };

export function intersectGuideRect(a: GuideRect, b: GuideRect): GuideRect | null {
  const rect = { left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) };
  return rect.right > rect.left && rect.bottom > rect.top ? rect : null;
}

export function placeGuidePanel(bounds: GuideRect, panel: GuideSize, targets: readonly GuideRect[], gap = 12) {
  const maxX = Math.max(bounds.left, bounds.right - panel.width);
  const maxY = Math.max(bounds.top, bounds.bottom - panel.height);
  const clampX = (x: number) => Math.min(maxX, Math.max(bounds.left, x));
  const clampY = (y: number) => Math.min(maxY, Math.max(bounds.top, y));
  const fallback = { left: (bounds.left + maxX) / 2, top: (bounds.top + maxY) / 2, target: null };
  if (panel.width > bounds.right - bounds.left || panel.height > bounds.bottom - bounds.top) return fallback;
  for (const target of targets) {
    const centerX = clampX((target.left + target.right - panel.width) / 2);
    const centerY = clampY((target.top + target.bottom - panel.height) / 2);
    const candidates = [
      { left: centerX, top: target.bottom + gap },
      { left: centerX, top: target.top - gap - panel.height },
      { left: target.right + gap, top: centerY },
      { left: target.left - gap - panel.width, top: centerY },
    ];
    for (const p of candidates) {
      if (p.left >= bounds.left && p.left <= maxX && p.top >= bounds.top && p.top <= maxY) return { ...p, target };
    }
  }
  return fallback;
}
