import { FONT, SCENE_LAYOUT } from './scene.logic';
import type { Scene, SceneEdge, SceneNode } from './scene.dto';

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const round = (value: number) => Math.round(value * 10) / 10;

function edgePath(sceneEdge: SceneEdge): string {
  const stroke = sceneEdge.stroke;
  const dash = stroke.dash.length > 0 ? ` stroke-dasharray="${stroke.dash.join(' ')}"` : '';
  const opacity = stroke.opacity < 1 ? ` opacity="${stroke.opacity}"` : '';
  return `<path d="${sceneEdge.path}" fill="none" stroke="${stroke.color}" stroke-width="${stroke.width}"${dash}${opacity}/>`;
}

function edgeLabel(sceneEdge: SceneEdge, scene: Scene): string {
  if (!sceneEdge.label) {
    return '';
  }
  const { text, x: centerX, y: centerY, width } = sceneEdge.label;
  const theme = scene.theme;
  return (
    `<rect x="${round(centerX - width / 2)}" y="${round(centerY - SCENE_LAYOUT.LABEL_HEIGHT_PX / 2)}" width="${round(width)}" height="${SCENE_LAYOUT.LABEL_HEIGHT_PX}" rx="${SCENE_LAYOUT.LABEL_RADIUS_PX}" fill="${theme.surface}" stroke="${theme.border}"/>` +
    `<text x="${round(centerX)}" y="${round(centerY)}" dominant-baseline="central" text-anchor="middle" font-family="${escape(theme.mono)}" font-size="${FONT.label}" fill="${theme.textMuted}">${escape(text)}</text>`
  );
}

function node(sceneNode: SceneNode, index: number, scene: Scene): string {
  const theme = scene.theme;
  const clip = `n${index}`;
  const tx = round(sceneNode.x + SCENE_LAYOUT.TEXT_X_PX);
  const line = (
    baseline: number,
    size: number,
    family: string,
    color: string,
    text: string,
    weight = 400,
  ) =>
    `<text x="${tx}" y="${round(sceneNode.y + baseline)}" font-family="${escape(family)}" font-size="${size}" font-weight="${weight}" fill="${color}">${escape(text)}</text>`;
  return [
    `<clipPath id="${clip}"><rect x="${sceneNode.x}" y="${sceneNode.y}" width="${sceneNode.width}" height="${sceneNode.height}" rx="${SCENE_LAYOUT.NODE_RADIUS_PX}"/></clipPath>`,
    `<rect x="${sceneNode.x}" y="${sceneNode.y}" width="${sceneNode.width}" height="${sceneNode.height}" rx="${SCENE_LAYOUT.NODE_RADIUS_PX}" fill="${theme.surface}" stroke="${theme.border}"/>`,
    `<rect x="${sceneNode.x}" y="${sceneNode.y}" width="${SCENE_LAYOUT.ACCENT_WIDTH_PX}" height="${sceneNode.height}" fill="${sceneNode.accent}" clip-path="url(#${clip})"/>`,
    line(
      SCENE_LAYOUT.CAPTION_Y_PX,
      FONT.caption,
      theme.sans,
      theme.textFaint,
      sceneNode.caption,
      500,
    ),
    line(SCENE_LAYOUT.NAME_Y_PX, FONT.name, theme.mono, theme.text, sceneNode.name, 500),
    sceneNode.detail
      ? line(SCENE_LAYOUT.DETAIL_Y_PX, FONT.detail, theme.sans, theme.textMuted, sceneNode.detail)
      : '',
  ].join('');
}

/** The scene as a standalone SVG document – text stays text, every colour is resolved. */
export function sceneSvg(scene: Scene): string {
  const theme = scene.theme;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${round(scene.width)}" height="${round(scene.height)}" viewBox="0 0 ${round(scene.width)} ${round(scene.height)}">`,
    `<rect width="100%" height="100%" fill="${theme.background}"/>`,
    `<text x="${SCENE_LAYOUT.PADDING_PX}" y="${SCENE_LAYOUT.TITLE_BASELINE_PX}" font-family="${escape(theme.sans)}" font-size="${FONT.title}" font-weight="600" fill="${theme.text}">${escape(scene.title)}</text>`,
    `<g>${scene.edges.map(edgePath).join('')}</g>`,
    `<g>${scene.nodes.map((sceneNode, index) => node(sceneNode, index, scene)).join('')}</g>`,
    // labels above nodes, as on the canvas – a short edge would otherwise hide its label
    `<g>${scene.edges.map((edge) => edgeLabel(edge, scene)).join('')}</g>`,
    '</svg>',
  ].join('\n');
}
