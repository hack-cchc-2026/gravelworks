/** Synthetic floor plan for the in-memory API, so the viewer has something to show without a backend. */
export const MOCK_PLAN = { width: 7200, height: 4800, dpi: 200 } as const;

export function syntheticPlanDataUrl(title: string, sheet: string): string {
  const { width: W, height: H } = MOCK_PLAN;
  const esc = (text: string) => text.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const grid: string[] = [];
  for (let x = 600; x < W - 400; x += 600) grid.push(`<line x1="${x}" y1="300" x2="${x}" y2="${H - 300}"/>`);
  for (let y = 600; y < H - 300; y += 600) grid.push(`<line x1="300" y1="${y}" x2="${W - 300}" y2="${y}"/>`);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<rect width="${W}" height="${H}" fill="#fdfdfb"/>
<g stroke="#e4e6ea" stroke-width="3">${grid.join('')}</g>
<rect x="300" y="300" width="${W - 600}" height="${H - 600}" fill="none" stroke="#1f2937" stroke-width="12"/>
<g fill="none" stroke="#111827" stroke-width="18" stroke-linejoin="miter">
  <path d="M1200 1000 H5200 V2400 H4200 V3600 H1200 Z"/>
  <path d="M2600 1000 V2200 M1200 2200 H3400 M3400 2200 V3600 M4200 2400 H3400" stroke-width="10"/>
  <rect x="1500" y="2500" width="900" height="700" stroke-width="6" stroke-dasharray="30 20"/>
</g>
<g fill="none" stroke="#6b7280" stroke-width="5">
  <path d="M1200 780 H5200 M1200 730 V830 M5200 730 V830"/>
  <path d="M940 1000 V3600 M890 1000 H990 M890 3600 H990"/>
  <circle cx="1900" cy="1600" r="60"/><circle cx="3900" cy="1600" r="60"/><circle cx="4700" cy="1600" r="60"/>
  <circle cx="2300" cy="2900" r="60"/><circle cx="3800" cy="3000" r="60"/>
</g>
<g font-family="Arial, Helvetica, sans-serif" fill="#374151">
  <text x="3200" y="740" font-size="90" text-anchor="middle">40,00 m</text>
  <text x="900" y="2300" font-size="90" text-anchor="middle" transform="rotate(-90 900 2300)">26,00 m</text>
  <text x="1850" y="1650" font-size="80" text-anchor="middle" dy="220">SALA 1</text>
  <text x="3900" y="1650" font-size="80" text-anchor="middle" dy="220">SALA 2</text>
  <text x="2300" y="3350" font-size="80" text-anchor="middle">BODEGA</text>
</g>
<g>
  <rect x="${W - 2300}" y="${H - 1100}" width="2000" height="800" fill="#fff" stroke="#1f2937" stroke-width="8"/>
  <path d="M${W - 2300} ${H - 800} H${W - 300} M${W - 2300} ${H - 550} H${W - 300}" stroke="#1f2937" stroke-width="5"/>
  <g font-family="Arial, Helvetica, sans-serif" fill="#111827">
    <text x="${W - 2240}" y="${H - 890}" font-size="110" font-weight="700">${esc(title)}</text>
    <text x="${W - 2240}" y="${H - 640}" font-size="80">PLANTA GENERAL · ${esc(sheet)}</text>
    <text x="${W - 2240}" y="${H - 400}" font-size="80">ESCALA 1:100 · PLANO DE EJEMPLO</text>
  </g>
</g>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
