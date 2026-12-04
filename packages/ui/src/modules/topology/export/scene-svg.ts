import { FONT, SCENE_LAYOUT as L, type Scene, type SceneEdge, type SceneNode } from './scene';

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const round = (n: number) => Math.round(n * 10) / 10;

function edgePath(e: SceneEdge): string {
  const s = e.stroke;
  const dash = s.dash.length > 0 ? ` stroke-dasharray="${s.dash.join(' ')}"` : '';
  const opacity = s.opacity < 1 ? ` opacity="${s.opacity}"` : '';
  return `<path d="${e.path}" fill="none" stroke="${s.color}" stroke-width="${s.width}"${dash}${opacity}/>`;
}

function edgeLabel(e: SceneEdge, scene: Scene): string {
  if (!e.label) {
    return '';
  }
  const { text, x, y, width } = e.label;
  const t = scene.theme;
  return (
    `<rect x="${round(x - width / 2)}" y="${round(y - L.LABEL_HEIGHT_PX / 2)}" width="${round(width)}" height="${L.LABEL_HEIGHT_PX}" rx="${L.LABEL_RADIUS_PX}" fill="${t.surface}" stroke="${t.border}"/>` +
    `<text x="${round(x)}" y="${round(y)}" dominant-baseline="central" text-anchor="middle" font-family="${escape(t.mono)}" font-size="${FONT.label}" fill="${t.textMuted}">${escape(text)}</text>`
  );
}

function node(n: SceneNode, index: number, scene: Scene): string {
  const t = scene.theme;
  const clip = `n${index}`;
  const tx = round(n.x + L.TEXT_X_PX);
  const line = (
    y: number,
    size: number,
    family: string,
    color: string,
    text: string,
    weight = 400,
  ) =>
    `<text x="${tx}" y="${round(n.y + y)}" font-family="${escape(family)}" font-size="${size}" font-weight="${weight}" fill="${color}">${escape(text)}</text>`;
  return [
    `<clipPath id="${clip}"><rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="${L.NODE_RADIUS_PX}"/></clipPath>`,
    `<rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="${L.NODE_RADIUS_PX}" fill="${t.surface}" stroke="${t.border}"/>`,
    `<rect x="${n.x}" y="${n.y}" width="${L.ACCENT_WIDTH_PX}" height="${n.height}" fill="${n.accent}" clip-path="url(#${clip})"/>`,
    line(L.CAPTION_Y_PX, FONT.caption, t.sans, t.textFaint, n.caption, 500),
    line(L.NAME_Y_PX, FONT.name, t.mono, t.text, n.name, 500),
    n.detail ? line(L.DETAIL_Y_PX, FONT.detail, t.sans, t.textMuted, n.detail) : '',
  ].join('');
}

/** The scene as a standalone SVG document – text stays text, every colour is resolved. */
export function sceneSvg(scene: Scene): string {
  const t = scene.theme;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${round(scene.width)}" height="${round(scene.height)}" viewBox="0 0 ${round(scene.width)} ${round(scene.height)}">`,
    `<rect width="100%" height="100%" fill="${t.background}"/>`,
    `<text x="${L.PADDING_PX}" y="${L.TITLE_BASELINE_PX}" font-family="${escape(t.sans)}" font-size="${FONT.title}" font-weight="600" fill="${t.text}">${escape(scene.title)}</text>`,
    `<g>${scene.edges.map(edgePath).join('')}</g>`,
    `<g>${scene.nodes.map((n, i) => node(n, i, scene)).join('')}</g>`,
    // labels above nodes, as on the canvas – a short edge would otherwise hide its label
    `<g>${scene.edges.map((e) => edgeLabel(e, scene)).join('')}</g>`,
    '</svg>',
  ].join('\n');
}
