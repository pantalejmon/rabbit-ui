import { FONT, SCENE_LAYOUT as L, type Scene, type SceneEdge, type SceneNode } from './scene';

/** Pixels per scene unit when the graph is small enough – sharp on high-density screens. */
const PREFERRED_SCALE = 2;
/**
 * Browsers refuse larger canvases (Chromium 32 767 px a side, Safari about 16 M pixels in all),
 * so big graphs are drawn smaller; the SVG export has no such limit.
 */
const MAX_SIDE_PX = 16_384;
const MAX_AREA_PX = 16_000_000;

/** The scale a `width` × `height` scene can be drawn at without exceeding the canvas limits. */
export function pngScale(width: number, height: number): number {
  return Math.min(
    PREFERRED_SCALE,
    MAX_SIDE_PX / width,
    MAX_SIDE_PX / height,
    Math.sqrt(MAX_AREA_PX / (width * height)),
  );
}

function drawNode(ctx: CanvasRenderingContext2D, n: SceneNode, scene: Scene): void {
  const t = scene.theme;
  ctx.beginPath();
  ctx.roundRect(n.x, n.y, n.width, n.height, L.NODE_RADIUS_PX);
  ctx.fillStyle = t.surface;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = n.accent;
  ctx.fillRect(n.x, n.y, L.ACCENT_WIDTH_PX, n.height);
  ctx.restore();
  ctx.strokeStyle = t.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  const x = n.x + L.TEXT_X_PX;
  ctx.font = `500 ${FONT.caption}px ${t.sans}`;
  ctx.fillStyle = t.textFaint;
  ctx.fillText(n.caption, x, n.y + L.CAPTION_Y_PX);
  ctx.font = `500 ${FONT.name}px ${t.mono}`;
  ctx.fillStyle = t.text;
  ctx.fillText(n.name, x, n.y + L.NAME_Y_PX);
  if (n.detail) {
    ctx.font = `${FONT.detail}px ${t.sans}`;
    ctx.fillStyle = t.textMuted;
    ctx.fillText(n.detail, x, n.y + L.DETAIL_Y_PX);
  }
}

function drawEdge(ctx: CanvasRenderingContext2D, e: SceneEdge): void {
  ctx.save();
  ctx.globalAlpha = e.stroke.opacity;
  ctx.strokeStyle = e.stroke.color;
  ctx.lineWidth = e.stroke.width;
  ctx.setLineDash(e.stroke.dash);
  ctx.stroke(new Path2D(e.path));
  ctx.restore();
}

function drawLabel(ctx: CanvasRenderingContext2D, e: SceneEdge, scene: Scene): void {
  if (!e.label) {
    return;
  }
  const t = scene.theme;
  const { text, x, y, width } = e.label;
  ctx.beginPath();
  ctx.roundRect(
    x - width / 2,
    y - L.LABEL_HEIGHT_PX / 2,
    width,
    L.LABEL_HEIGHT_PX,
    L.LABEL_RADIUS_PX,
  );
  ctx.fillStyle = t.surface;
  ctx.fill();
  ctx.strokeStyle = t.border;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.font = `${FONT.label}px ${t.mono}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = t.textMuted;
  ctx.fillText(text, x, y);
  ctx.textAlign = 'start';
  ctx.textBaseline = 'alphabetic';
}

/**
 * The scene drawn on a canvas. Drawn directly rather than from the SVG: an SVG loaded as an
 * image cannot use the page's web fonts.
 */
export async function scenePng(scene: Scene): Promise<Blob> {
  await document.fonts.ready;
  const scale = pngScale(scene.width, scene.height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(scene.width * scale);
  canvas.height = Math.ceil(scene.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('The browser could not create an image of this size.');
  }
  const t = scene.theme;
  ctx.scale(scale, scale);
  ctx.fillStyle = t.background;
  ctx.fillRect(0, 0, scene.width, scene.height);
  ctx.font = `600 ${FONT.title}px ${t.sans}`;
  ctx.fillStyle = t.text;
  ctx.fillText(scene.title, L.PADDING_PX, L.TITLE_BASELINE_PX);
  scene.edges.forEach((e) => drawEdge(ctx, e));
  scene.nodes.forEach((n) => drawNode(ctx, n, scene));
  // labels above nodes, as on the canvas – a short edge would otherwise hide its label
  scene.edges.forEach((e) => drawLabel(ctx, e, scene));

  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The browser could not encode the PNG.'))),
      'image/png',
    ),
  );
}
