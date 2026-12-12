(() => {
  const data = window.DASHBOARD_DATA;
  const fmt = new Intl.NumberFormat('ru-RU');
  const pctFmt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
  const dateFmt = new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: 'short' });

  const n = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
  const int = (value) => fmt.format(Math.round(n(value)));
  const pct = (value) => `${pctFmt.format(n(value) * 100)}%`;
  const pos = (value) => pctFmt.format(n(value));
  const date = (iso) => dateFmt.format(new Date(`${iso}T00:00:00Z`));
  const esc = (value) =>
    String(value).replace(
      /[&<>"']/g,
      (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
    );

  function chart(series, options = {}) {
    if (!series || series.length < 2) return '';

    const width = options.width ?? 640;
    const height = options.height ?? 180;
    const pad = { top: 14, right: 10, bottom: 22, left: 38 };
    const keys = options.keys ?? [
      { key: 'metrikaVisits', color: '#FFB800' },
      { key: 'umamiVisits', color: '#00D4FF' },
    ];
    const grid = options.grid ?? '#1E3A5F';
    const label = options.label ?? '#8BA3C7';
    const strokeWidth = options.strokeWidth ?? 2;
    const innerWidth = width - pad.left - pad.right;
    const innerHeight = height - pad.top - pad.bottom;
    const max = Math.max(1, ...series.flatMap((point) => keys.map((key) => n(point[key.key]))));
    const x = (index) => pad.left + (index * innerWidth) / Math.max(1, series.length - 1);
    const y = (value) => pad.top + innerHeight - (n(value) / max) * innerHeight;

    const gridLines = [0, 0.25, 0.5, 0.75, 1]
      .map((part) => {
        const value = Math.round(max * part);
        const lineY = y(value);
        return `<line x1="${pad.left}" y1="${lineY}" x2="${width - pad.right}" y2="${lineY}" stroke="${grid}" stroke-width="1" />
          <text x="${pad.left - 7}" y="${lineY + 4}" fill="${label}" font-size="9" text-anchor="end">${int(value)}</text>`;
      })
      .join('');

    const lines = keys
      .map((key) => {
        const points = series
          .map((point, index) => `${x(index)},${y(point[key.key])}`)
          .join(' ');
        return `<polyline points="${points}" fill="none" stroke="${key.color}" stroke-width="${strokeWidth}" stroke-linejoin="round" stroke-linecap="round" />`;
      })
      .join('');

    return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Динамика визитов">
      ${gridLines}
      ${lines}
      <text x="${pad.left}" y="${height - 5}" fill="${label}" font-size="9">${date(series[0].date)}</text>
      <text x="${width - pad.right}" y="${height - 5}" fill="${label}" font-size="9" text-anchor="end">${date(series[series.length - 1].date)}</text>
    </svg>`;
  }

  function sparkline(series, color, width = 160, height = 44) {
    const max = Math.max(1, ...series.map((point) => n(point.metrikaVisits)));
    const points = series
      .map((point, index) => {
        const x = (index * width) / Math.max(1, series.length - 1);
        const y = height - (n(point.metrikaVisits) / max) * height;
        return `${x},${y}`;
      })
      .join(' ');
    return `<svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${points}" fill="none" stroke="${color}" stroke-width="2" /></svg>`;
  }

  window.D = {
    data,
    apps: data.apps,
    totals: data.totals,
    n,
    int,
    pct,
    pos,
    date,
    esc,
    chart,
    sparkline,
  };
})();
