import type { StrokeStyle, StyleSource } from './scene.dto';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** `"5px, 4px"` or `"none"` → `[5, 4]` or `[]`. */
function dashArray(value: string): number[] {
  return value === 'none' || value === ''
    ? []
    : value
        .split(/[\s,]+/)
        .map((part) => parseFloat(part))
        .filter((value) => Number.isFinite(value));
}

/**
 * Theme tokens and edge strokes as the page currently draws them: tokens from the root
 * element, strokes from a hidden path with the edge's classes inside `container` (the canvas),
 * so topology.css stays the one place edges are styled.
 */
export function readStyle(container: HTMLElement): StyleSource & { dispose(): void } {
  const root = getComputedStyle(document.documentElement);
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.position = 'absolute';
  svg.style.width = '0';
  svg.style.height = '0';
  const path = document.createElementNS(SVG_NS, 'path');
  svg.appendChild(path);
  container.appendChild(svg);
  const strokes = new Map<string, StrokeStyle>();

  return {
    token: (name) => root.getPropertyValue(name).trim(),
    stroke: (className) => {
      let style = strokes.get(className);
      if (!style) {
        path.setAttribute('class', className);
        const css = getComputedStyle(path);
        style = {
          color: css.stroke,
          width: parseFloat(css.strokeWidth) || 1,
          dash: dashArray(css.strokeDasharray),
          opacity: parseFloat(css.opacity) || 1,
        };
        strokes.set(className, style);
      }
      return style;
    },
    dispose: () => svg.remove(),
  };
}
