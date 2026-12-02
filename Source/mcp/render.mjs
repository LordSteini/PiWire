import {fileURLToPath} from 'node:url';
import {Resvg} from '@resvg/resvg-js';
import PDFDocument from 'pdfkit';
import SVGtoPDF from 'svg-to-pdfkit';
import C from '../web/core.js';

const font = fileURLToPath(new URL('./node_modules/@expo-google-fonts/noto-serif/400Regular/NotoSerif_400Regular.ttf', import.meta.url));

export function schematic(project, box, snapshot, printing = false) {
  let readings;
  if (snapshot) {
    readings = new Map(project.parts.map(part => [part.id, {}]));
    for (const warning of snapshot.warnings ?? []) {
      const reading = readings.get(warning.part) ??
        (warning.code === 'gpio-overload' && readings.get(project.parts.find(part => part.kind === 'pi')?.id));
      if (!reading) continue;
      if (warning.code === 'unsupported') reading.unsupported = true;
      else if(['overload','lamp-overload','gpio-overload','voltage-overload','reverse-polarity','fuse-overload','fuse-blown','logic-conflict'].includes(warning.code))reading.warning = true;
    }
    for (const [part, closed] of Object.entries(snapshot.switches ?? {})) {
      if (closed && readings.has(part)) readings.get(part).closed = true;
    }
    for (const item of snapshot.measurements ?? []) {
      const reading = readings.get(item.id);
      if (!reading) continue;
      reading.measurement = item;
      if(item.model==='lamp')reading.lamp=item.brightness??0;
      if (item.model === 'led' || project.parts.find(part => part.id === item.id)?.kind === 'led') reading.led = item.current;
    }
  }
  return C.svg(project, {standalone: true, printing, box, readings});
}

export function symbolPreview(symbol) {
  const part = C.makeSymbol(symbol, 0, 0);
  return schematic({version: 2, title: symbol.name, parts: [part], wires: []});
}

export function png(svg, maxPixels = 1600) {
  const [, w, h] = svg.match(/\bwidth="([\d.]+)" height="([\d.]+)"/);
  return new Resvg(svg, {
    background: '#ffffff',
    fitTo: {mode: Number(w) >= Number(h) ? 'width' : 'height', value: maxPixels},
    font: {loadSystemFonts: false, fontFiles: [font], defaultFontFamily: 'Noto Serif', serifFamily: 'Noto Serif'},
  }).render().asPng();
}

export function pdf(svg) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({size: 'A4', margin: 0});
    const chunks = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.once('end', () => resolve(Buffer.concat(chunks)));
    doc.once('error', reject);
    const margin = 28;
    SVGtoPDF(doc, svg, margin, margin, {
      width: doc.page.width - 2 * margin, height: doc.page.height - 2 * margin,
      preserveAspectRatio: 'xMidYMid meet', fontCallback: () => font,
    });
    doc.end();
  });
}
