import { FONT, SCENE_LAYOUT } from './scene.logic';
import type { Scene, SceneEdge, SceneNode } from './scene.dto';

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

function drawNode(ctx: CanvasRenderingContext2D, sceneNode: SceneNode, scene: Scene): void {
  const theme = scene.theme;
  ctx.beginPath();
  ctx.roundRect(
    sceneNode.x,
    sceneNode.y,
    sceneNode.width,
    sceneNode.height,
    SCENE_LAYOUT.NODE_RADIUS_PX,
  );
  ctx.fillStyle = theme.surface;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = sceneNode.accent;
  ctx.fillRect(sceneNode.x, sceneNode.y, SCENE_LAYOUT.ACCENT_WIDTH_PX, sceneNode.height);
  ctx.restore();
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  const textX = sceneNode.x + SCENE_LAYOUT.TEXT_X_PX;
  ctx.font = `500 ${FONT.caption}px ${theme.sans}`;
  ctx.fillStyle = theme.textFaint;
  ctx.fillText(sceneNode.caption, textX, sceneNode.y + SCENE_LAYOUT.CAPTION_Y_PX);
  ctx.font = `500 ${FONT.name}px ${theme.mono}`;
  ctx.fillStyle = theme.text;
  ctx.fillText(sceneNode.name, textX, sceneNode.y + SCENE_LAYOUT.NAME_Y_PX);
  if (sceneNode.detail) {
    ctx.font = `${FONT.detail}px ${theme.sans}`;
    ctx.fillStyle = theme.textMuted;
    ctx.fillText(sceneNode.detail, textX, sceneNode.y + SCENE_LAYOUT.DETAIL_Y_PX);
  }
}

function drawEdge(ctx: CanvasRenderingContext2D, sceneEdge: SceneEdge): void {
  ctx.save();
  ctx.globalAlpha = sceneEdge.stroke.opacity;
  ctx.strokeStyle = sceneEdge.stroke.color;
  ctx.lineWidth = sceneEdge.stroke.width;
  ctx.setLineDash(sceneEdge.stroke.dash);
  ctx.stroke(new Path2D(sceneEdge.path));
  ctx.restore();
}

function drawLabel(ctx: CanvasRenderingContext2D, sceneEdge: SceneEdge, scene: Scene): void {
  if (!sceneEdge.label) {
    return;
  }
  const theme = scene.theme;
  const { text, x: centerX, y: centerY, width } = sceneEdge.label;
  ctx.beginPath();
  ctx.roundRect(
    centerX - width / 2,
    centerY - SCENE_LAYOUT.LABEL_HEIGHT_PX / 2,
    width,
    SCENE_LAYOUT.LABEL_HEIGHT_PX,
    SCENE_LAYOUT.LABEL_RADIUS_PX,
  );
  ctx.fillStyle = theme.surface;
  ctx.fill();
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.font = `${FONT.label}px ${theme.mono}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = theme.textMuted;
  ctx.fillText(text, centerX, centerY);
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
  const theme = scene.theme;
  ctx.scale(scale, scale);
  ctx.fillStyle = theme.background;
  ctx.fillRect(0, 0, scene.width, scene.height);
  ctx.font = `600 ${FONT.title}px ${theme.sans}`;
  ctx.fillStyle = theme.text;
  ctx.fillText(scene.title, SCENE_LAYOUT.PADDING_PX, SCENE_LAYOUT.TITLE_BASELINE_PX);
  scene.edges.forEach((edge) => drawEdge(ctx, edge));
  scene.nodes.forEach((node) => drawNode(ctx, node, scene));
  // labels above nodes, as on the canvas – a short edge would otherwise hide its label
  scene.edges.forEach((edge) => drawLabel(ctx, edge, scene));

  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The browser could not encode the PNG.'))),
      'image/png',
    ),
  );
}
