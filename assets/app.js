'use strict';

/* ---------- constants & state ---------- */

const DECADES = [1980, 1990, 2000, 2010];
const POS = ['PG', 'SG', 'SF', 'PF', 'C'];
const POS_NAME = { PG: 'Point guard', SG: 'Shooting guard', SF: 'Small forward', PF: 'Power forward', C: 'Center' };
const METRICS = {
    height: { label: 'Height', key: 'height_in', fmt: (v) => fmtHeight(v) },
    weight: { label: 'Weight', key: 'weight_lb', fmt: (v) => `${Math.round(v)} lb` },
};

const state = { decade: 2010, talentPos: 'All', metric: 'height', team: 'LAL' };
let DATA = [];
let SHAPES = {};

const $ = (sel) => document.querySelector(sel);
const decadeOf = (season) => Math.floor(season / 10) * 10;
const decadeLabel = (d) => `${d}s`;
const posVar = (p) => `var(--s${POS.indexOf(p) + 1})`;

function fmtHeight(inches) {
    const r = Math.round(inches * 10) / 10;
    const feet = Math.floor(r / 12);
    const rest = r - feet * 12;
    return `${feet}′${Number.isInteger(rest) ? rest : rest.toFixed(1)}″`;
}

function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/* ---------- tooltip ---------- */

const tip = {
    show(html, event) {
        const el = $('#tooltip');
        el.innerHTML = html;
        el.hidden = false;
        const pad = 14;
        const { innerWidth: w, innerHeight: h } = window;
        const r = el.getBoundingClientRect();
        let x = event.clientX + pad;
        let y = event.clientY + pad;
        if (x + r.width > w - 8) x = event.clientX - r.width - pad;
        if (y + r.height > h - 8) y = event.clientY - r.height - pad;
        el.style.left = `${x}px`;
        el.style.top = `${y}px`;
    },
    hide() { $('#tooltip').hidden = true; },
};

/* Escapes text that comes from the data before it goes into tooltip HTML. */
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- state <-> URL ---------- */

function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    const d = Number(p.get('decade'));
    if (DECADES.includes(d)) state.decade = d;
    if (POS.includes(p.get('pos'))) state.talentPos = p.get('pos');
    if (p.get('metric') in METRICS) state.metric = p.get('metric');
    if (p.get('team')) state.team = p.get('team');
}

function writeHash() {
    const p = new URLSearchParams({ decade: state.decade, metric: state.metric, team: state.team });
    if (state.talentPos !== 'All') p.set('pos', state.talentPos);
    history.replaceState(null, '', `#${p}`);
}

/* ---------- data helpers ---------- */

const inDecade = (d, rows = DATA) => rows.filter((r) => decadeOf(r.season) === d);
const withBio = (rows) => rows.filter((r) => !r.bio_ambiguous);
const uniquePlayers = (rows) => new Set(rows.map((r) => r.player)).size;

function parseRow(r) {
    const n = (v) => (v === '' ? null : +v);
    return {
        player: r.player, season: +r.season, team_code: r.team_code, team: r.team, pos: r.pos,
        height_in: n(r.height_in), weight_lb: n(r.weight_lb), age: n(r.age),
        international: r.international === '1', college: r.college,
        games: n(r.games), ppg: n(r.ppg), fg_pct: n(r.fg_pct), ft_pct: n(r.ft_pct),
        bio_ambiguous: r.bio_ambiguous === '1',
    };
}

/* ---------- chart scaffolding ---------- */

function frame(container, height, margin) {
    const el = $(`[data-chart="${container}"]`);
    const width = Math.max(320, el.clientWidth);
    const svg = d3.select(el).selectAll('svg').data([null]).join('svg')
        .attr('viewBox', `0 0 ${width} ${height}`)
        .attr('role', 'img');
    svg.selectAll('*').remove();
    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);
    return { el, svg, g, w: width - margin.left - margin.right, h: height - margin.top - margin.bottom };
}

/** Adds a "Show table" toggle under a chart; the table reads from el._table. */
function attachTable(name) {
    const el = $(`[data-chart="${name}"]`);
    const btn = document.createElement('button');
    btn.className = 'table-toggle';
    btn.type = 'button';
    btn.textContent = 'Show as table';
    const box = document.createElement('div');
    box.hidden = true;
    el.after(btn, box);
    btn.addEventListener('click', () => {
        box.hidden = !box.hidden;
        btn.textContent = box.hidden ? 'Show as table' : 'Hide table';
        renderTable(el, box);
    });
    el._tableBox = box;
}

function renderTable(el, box = el._tableBox) {
    if (!box || box.hidden || !el._table) return;
    const { columns, rows } = el._table;
    const table = d3.create('table');
    table.append('thead').append('tr').selectAll('th').data(columns).join('th')
        .attr('class', (c) => (c.num ? 'num' : null)).text((c) => c.label);
    table.append('tbody').selectAll('tr').data(rows).join('tr')
        .selectAll('td').data((r) => columns.map((c) => ({ c, v: r[c.key] }))).join('td')
        .attr('class', (d) => (d.c.num ? 'num' : null)).text((d) => (d.c.fmt ? d.c.fmt(d.v) : d.v));
    box.replaceChildren(table.node());
}

function setTable(name, table) {
    const el = $(`[data-chart="${name}"]`);
    el._table = table;
    renderTable(el);
}

function legend(name, keys, shape = false) {
    const box = d3.select(`[data-legend="${name}"]`);
    box.selectAll('*').remove();
    keys.forEach((p) => {
        const item = box.append('span');
        const s = item.append('svg').attr('viewBox', '-7 -7 14 14').attr('aria-hidden', true);
        if (shape) s.append('path').attr('d', d3.symbol(SHAPES[p], 70)()).style('fill', posVar(p));
        else s.append('rect').attr('x', -6).attr('y', -6).attr('width', 12).attr('height', 12).attr('rx', 3).style('fill', posVar(p));
        item.append('text').text(`${POS_NAME[p]} (${p})`);
    });
}

/* ---------- 0. KPIs ---------- */

function renderKpis() {
    const rows = inDecade(state.decade);
    const base = inDecade(1980);
    const bio = withBio(rows);
    const baseBio = withBio(base);
    const avg = (rs, k) => d3.mean(rs, (r) => r[k]);
    const intl = new Set(rows.filter((r) => r.international).map((r) => r.player)).size;
    const players = uniquePlayers(rows);
    const vs = state.decade === 1980 ? '' : ' vs 1980s';
    const delta = (a, b, f) => (state.decade === 1980 ? 'baseline decade' : `${a - b >= 0 ? '+' : '−'}${f(Math.abs(a - b))}${vs}`);

    const cards = [
        ['Players', d3.format(',')(players), delta(players, uniquePlayers(base), d3.format(','))],
        ['Average height', fmtHeight(avg(bio, 'height_in')), delta(avg(bio, 'height_in'), avg(baseBio, 'height_in'), (v) => `${v.toFixed(2)} in`)],
        ['Average weight', `${Math.round(avg(bio, 'weight_lb'))} lb`, delta(avg(bio, 'weight_lb'), avg(baseBio, 'weight_lb'), (v) => `${v.toFixed(1)} lb`)],
        ['International players', d3.format(',')(intl), `${d3.format('.1%')(intl / players)} of players`],
        ['Median age', `${d3.median(rows, (r) => r.age)}`, `${decadeLabel(state.decade)} player-seasons`],
    ];
    d3.select('#kpis').selectAll('.kpi').data(cards).join((enter) => {
        const k = enter.append('article').attr('class', 'kpi');
        k.append('span'); k.append('strong'); k.append('small');
        return k;
    }).call((k) => {
        k.select('span').text((d) => d[0]);
        k.select('strong').text((d) => d[1]);
        k.select('small').text((d) => d[2]);
    });
}

/* ---------- 1. Talent sources ---------- */

function renderTalent() {
    let rows = withBio(inDecade(state.decade));
    if (state.talentPos !== 'All') rows = rows.filter((r) => r.pos === state.talentPos);

    const byCollege = d3.rollup(rows.filter((r) => !r.international && r.college), (v) => new Set(v.map((r) => r.player)).size, (r) => r.college);
    const top = [...byCollege].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 8)
        .map(([name, count]) => ({ name, count, intl: false }));
    const intl = new Set(rows.filter((r) => r.international).map((r) => r.player)).size;
    const bars = [...top, { name: 'International', count: intl, intl: true }].sort((a, b) => b.count - a.count);
    const total = uniquePlayers(rows);

    const rowH = 34;
    const { svg, g, w } = frame('talent', bars.length * rowH + 30, { top: 6, right: 70, bottom: 24, left: 130 });
    svg.attr('aria-label', `Top player sources in the ${decadeLabel(state.decade)}`);
    const x = d3.scaleLinear().domain([0, d3.max(bars, (d) => d.count) || 1]).nice().range([0, w]);
    const y = d3.scaleBand().domain(bars.map((d) => d.name)).range([0, bars.length * rowH]).padding(0.32);

    g.append('g').attr('class', 'grid').attr('transform', `translate(0,${bars.length * rowH})`)
        .call(d3.axisBottom(x).ticks(5).tickSize(-bars.length * rowH).tickFormat(''));
    g.append('g').attr('class', 'axis').attr('transform', `translate(0,${bars.length * rowH})`).call(d3.axisBottom(x).ticks(5));

    const row = g.selectAll('.row').data(bars).join('g').attr('transform', (d) => `translate(0,${y(d.name)})`);
    row.append('path')
        .attr('d', (d) => roundedBar(x(d.count), y.bandwidth(), 4))
        .style('fill', (d) => (d.intl ? 'var(--s2)' : 'var(--s1)'));
    row.append('text').attr('class', (d) => `label${d.intl ? '' : ' muted-label'}`)
        .attr('x', -10).attr('y', y.bandwidth() / 2).attr('dy', '0.35em').attr('text-anchor', 'end')
        .style('font-weight', (d) => (d.intl ? 600 : null)).text((d) => d.name);
    row.append('text').attr('class', 'value').attr('x', (d) => x(d.count) + 8).attr('y', y.bandwidth() / 2).attr('dy', '0.35em')
        .text((d) => d.count);
    row.append('rect').attr('class', 'hit').attr('x', -130).attr('y', -6).attr('width', w + 190).attr('height', y.bandwidth() + 12)
        .on('mousemove', (e, d) => tip.show(`<b>${esc(d.name)}</b><br>${d.count} players · ${d3.format('.1%')(d.count / total)} of the ${decadeLabel(state.decade)}${state.talentPos === 'All' ? '' : ` ${state.talentPos}s`}`, e))
        .on('mouseleave', tip.hide);

    setTable('talent', {
        columns: [{ key: 'name', label: 'Source' }, { key: 'count', label: 'Players', num: true }, { key: 'share', label: 'Share', num: true, fmt: d3.format('.1%') }],
        rows: bars.map((d) => ({ ...d, share: d.count / total })),
    });
}

/** Horizontal bar with a square baseline end and rounded data end. */
function roundedBar(width, height, r) {
    const rr = Math.min(r, width / 2, height / 2);
    if (width <= 0) return '';
    return `M0,0H${width - rr}Q${width},0 ${width},${rr}V${height - rr}Q${width},${height} ${width - rr},${height}H0Z`;
}

/* ---------- 2. Positions ---------- */

function renderPositions() {
    const rows = DECADES.map((d) => {
        const rs = inDecade(d);
        const counts = d3.rollup(rs, (v) => v.length, (r) => r.pos);
        let x0 = 0;
        const segs = POS.map((p) => {
            const share = (counts.get(p) || 0) / rs.length;
            const seg = { decade: d, pos: p, share, count: counts.get(p) || 0, x0 };
            x0 += share;
            return seg;
        });
        return { decade: d, segs, total: rs.length };
    });

    const rowH = 46;
    const { svg, g, w } = frame('positions', rows.length * rowH + 8, { top: 4, right: 8, bottom: 4, left: 60 });
    svg.attr('aria-label', 'Share of player-seasons by position for each decade');
    const x = d3.scaleLinear().domain([0, 1]).range([0, w]);
    const y = d3.scaleBand().domain(DECADES).range([0, rows.length * rowH]).padding(0.25);

    const row = g.selectAll('.row').data(rows).join('g')
        .attr('transform', (d) => `translate(0,${y(d.decade)})`)
        .style('opacity', (d) => (d.decade === state.decade ? 1 : 0.42));
    row.append('text').attr('class', 'label').attr('x', -12).attr('y', y.bandwidth() / 2).attr('dy', '0.35em').attr('text-anchor', 'end')
        .style('font-weight', (d) => (d.decade === state.decade ? 700 : 400)).text((d) => decadeLabel(d.decade));

    const seg = row.selectAll('.seg').data((d) => d.segs).join('g').attr('class', 'seg');
    seg.append('rect')
        .attr('x', (d) => x(d.x0)).attr('width', (d) => Math.max(0, x(d.share) - 2))
        .attr('height', y.bandwidth()).attr('rx', 3)
        .style('fill', (d) => posVar(d.pos));
    seg.append('text').attr('x', (d) => x(d.x0) + 8).attr('y', y.bandwidth() / 2).attr('dy', '0.35em')
        .style('fill', (d) => (d.pos === 'SF' || d.pos === 'PF' ? '#0b0b0b' : '#ffffff'))
        .style('font-size', '12px').style('font-weight', 600)
        .text((d) => (x(d.share) > 70 ? `${d.pos} ${d3.format('.0%')(d.share)}` : x(d.share) > 34 ? d3.format('.0%')(d.share) : ''));
    seg.append('rect').attr('class', 'hit').attr('x', (d) => x(d.x0)).attr('width', (d) => x(d.share)).attr('height', y.bandwidth())
        .on('mousemove', (e, d) => tip.show(`<b>${decadeLabel(d.decade)} · ${POS_NAME[d.pos]}</b><br>${d3.format(',')(d.count)} player-seasons · ${d3.format('.1%')(d.share)}`, e))
        .on('mouseleave', tip.hide);
    row.on('click', (e, d) => setDecade(d.decade)).style('cursor', 'pointer');

    legend('positions', POS);
    setTable('positions', {
        columns: [{ key: 'decade', label: 'Decade', fmt: decadeLabel }, ...POS.map((p) => ({ key: p, label: p, num: true, fmt: d3.format('.1%') }))],
        rows: rows.map((r) => Object.fromEntries([['decade', r.decade], ...r.segs.map((s) => [s.pos, s.share])])),
    });
}

/* ---------- 3. Size heatmap ---------- */

function renderHeatmap() {
    const m = METRICS[state.metric];
    const bio = withBio(DATA);
    const cells = [];
    for (const p of POS) {
        for (const d of DECADES) {
            const rs = bio.filter((r) => r.pos === p && decadeOf(r.season) === d);
            cells.push({ pos: p, decade: d, value: d3.mean(rs, (r) => r[m.key]), n: rs.length });
        }
    }
    const ramp = ['--q1', '--q2', '--q3', '--q4', '--q5', '--q6', '--q7'].map(cssVar);
    const color = d3.scaleQuantize().domain(d3.extent(cells, (c) => c.value)).range(ramp);

    const cellH = 46;
    const narrow = $('[data-chart="heatmap"]').clientWidth < 560;
    const { svg, g, w } = frame('heatmap', POS.length * cellH + 34, { top: 28, right: 4, bottom: 6, left: narrow ? 36 : 130 });
    svg.attr('aria-label', `Average ${m.label.toLowerCase()} by position and decade`);
    const x = d3.scaleBand().domain(DECADES).range([0, w]).padding(0.04);
    const y = d3.scaleBand().domain(POS).range([0, POS.length * cellH]).padding(0.06);

    g.selectAll('.col').data(DECADES).join('text').attr('class', 'label')
        .attr('x', (d) => x(d) + x.bandwidth() / 2).attr('y', -10).attr('text-anchor', 'middle')
        .style('font-weight', (d) => (d === state.decade ? 700 : 400)).text(decadeLabel);
    g.selectAll('.rowl').data(POS).join('text').attr('class', 'label muted-label')
        .attr('x', -12).attr('y', (p) => y(p) + y.bandwidth() / 2).attr('dy', '0.35em').attr('text-anchor', 'end')
        .text((p) => (narrow ? p : POS_NAME[p]));

    const cell = g.selectAll('.cell').data(cells).join('g').attr('transform', (c) => `translate(${x(c.decade)},${y(c.pos)})`);
    cell.append('rect').attr('width', x.bandwidth()).attr('height', y.bandwidth()).attr('rx', 6)
        .attr('fill', (c) => color(c.value))
        .attr('stroke', (c) => (c.decade === state.decade ? cssVar('--ink') : 'none')).attr('stroke-width', 2);
    cell.append('text').attr('x', x.bandwidth() / 2).attr('y', y.bandwidth() / 2).attr('dy', '0.35em').attr('text-anchor', 'middle')
        .style('font-size', narrow ? '11px' : '13px').style('font-weight', 600).style('font-variant-numeric', 'tabular-nums')
        .attr('fill', (c) => (d3.hsl(color(c.value)).l > 0.62 ? '#0b0b0b' : '#ffffff'))
        .text((c) => m.fmt(c.value));
    cell.append('rect').attr('class', 'hit').attr('width', x.bandwidth()).attr('height', y.bandwidth())
        .on('mousemove', (e, c) => tip.show(`<b>${POS_NAME[c.pos]} · ${decadeLabel(c.decade)}</b><br>Average ${m.label.toLowerCase()}: ${m.fmt(c.value)}<br>${d3.format(',')(c.n)} player-seasons`, e))
        .on('mouseleave', tip.hide)
        .on('click', (e, c) => setDecade(c.decade)).style('cursor', 'pointer');

    setTable('heatmap', {
        columns: [{ key: 'pos', label: 'Position', fmt: (p) => POS_NAME[p] }, ...DECADES.map((d) => ({ key: d, label: decadeLabel(d), num: true, fmt: m.fmt }))],
        rows: POS.map((p) => Object.fromEntries([['pos', p], ...cells.filter((c) => c.pos === p).map((c) => [c.decade, c.value])])),
    });
}

/* ---------- shared line chart (age + small multiples) ---------- */

function lineChart({ target, series, yFormat, tipFormat, height = 240, band = null, title }) {
    const el = typeof target === 'string' ? $(`[data-chart="${target}"]`) : target;
    const width = Math.max(300, el.clientWidth);
    const margin = { top: 10, right: 16, bottom: 26, left: 48 };
    const w = width - margin.left - margin.right;
    const h = height - margin.top - margin.bottom;
    const svg = d3.select(el).selectAll('svg').data([null]).join('svg').attr('viewBox', `0 0 ${width} ${height}`)
        .attr('role', 'img').attr('aria-label', title);
    svg.selectAll('*').remove();
    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const x = d3.scaleLinear().domain(d3.extent(series, (d) => d.season)).range([0, w]);
    const lo = d3.min(series, (d) => (band ? d.lo : d.value));
    const hi = d3.max(series, (d) => (band ? d.hi : d.value));
    const pad = (hi - lo) * 0.12 || 1;
    const y = d3.scaleLinear().domain([lo - pad, hi + pad]).nice().range([h, 0]);

    // selected decade shading
    g.append('rect').attr('x', x(state.decade)).attr('width', x(Math.min(state.decade + 9, x.domain()[1])) - x(state.decade))
        .attr('height', h).attr('fill', 'var(--band)').style('fill', 'var(--band)');
    g.append('g').attr('class', 'grid').call(d3.axisLeft(y).ticks(4).tickSize(-w).tickFormat(''));
    g.append('g').attr('class', 'axis').attr('transform', `translate(0,${h})`)
        .call(d3.axisBottom(x).tickValues([1980, 1990, 2000, 2010, 2019]).tickFormat(d3.format('d')));
    g.append('g').attr('class', 'axis').call(d3.axisLeft(y).ticks(4).tickFormat(yFormat));

    if (band) {
        g.append('path').datum(series).style('fill', 'var(--s1)').style('opacity', 0.16)
            .attr('d', d3.area().x((d) => x(d.season)).y0((d) => y(d.lo)).y1((d) => y(d.hi)).curve(d3.curveMonotoneX));
    }
    g.append('path').datum(series).style('fill', 'none').style('stroke', 'var(--s1)').attr('stroke-width', 2)
        .attr('d', d3.line().x((d) => x(d.season)).y((d) => y(d.value)).curve(d3.curveMonotoneX));

    // crosshair + tooltip
    const cross = g.append('line').attr('y1', 0).attr('y2', h).style('stroke', 'var(--axis)').style('display', 'none');
    const dot = g.append('circle').attr('r', 4.5).style('fill', 'var(--s1)').style('stroke', 'var(--surface)').attr('stroke-width', 2).style('display', 'none');
    const bisect = d3.bisector((d) => d.season).center;
    g.append('rect').attr('class', 'hit').attr('width', w).attr('height', h)
        .on('mousemove', (e) => {
            const [mx] = d3.pointer(e);
            const d = series[bisect(series, x.invert(mx))];
            cross.style('display', null).attr('x1', x(d.season)).attr('x2', x(d.season));
            dot.style('display', null).attr('cx', x(d.season)).attr('cy', y(d.value));
            tip.show(tipFormat(d), e);
        })
        .on('mouseleave', () => { cross.style('display', 'none'); dot.style('display', 'none'); tip.hide(); });
}

/* ---------- 4. Age ---------- */

function renderAge() {
    const series = d3.groups(DATA, (r) => r.season).map(([season, rs]) => {
        const ages = rs.map((r) => r.age).sort(d3.ascending);
        return { season, value: d3.median(ages), lo: d3.quantile(ages, 0.25), hi: d3.quantile(ages, 0.75), n: rs.length };
    }).sort((a, b) => a.season - b.season);

    lineChart({
        target: 'age', series, band: true, height: 260, title: 'Median player age by season',
        yFormat: (v) => `${v}`,
        tipFormat: (d) => `<b>${d.season}</b><br>Median age ${d.value}<br>Middle 50%: ${d.lo}–${d.hi}<br>${d.n} player-seasons`,
    });
}

/* ---------- 5. Roster explorer ---------- */

function teamsForDecade() {
    const rows = inDecade(state.decade);
    const latestName = d3.rollup(rows, (v) => v.sort((a, b) => b.season - a.season)[0].team, (r) => r.team_code);
    return [...latestName].map(([code, name]) => ({ code, name })).sort((a, b) => a.name.localeCompare(b.name));
}

function syncTeamSelect() {
    const teams = teamsForDecade();
    if (!teams.some((t) => t.code === state.team)) {
        state.team = (teams.find((t) => t.code === 'LAL') || teams[0]).code;
    }
    const sel = d3.select('#team-select');
    sel.selectAll('option').data(teams, (t) => t.code).join('option')
        .attr('value', (t) => t.code).text((t) => `${t.name} (${t.code})`);
    sel.property('value', state.team);
}

function renderRoster() {
    const rows = withBio(inDecade(state.decade)).filter((r) => r.team_code === state.team && r.height_in && r.weight_lb);
    const { svg, g, w, h } = frame('roster', 420, { top: 12, right: 20, bottom: 44, left: 56 });
    const teamName = rows[0]?.team || state.team;
    svg.attr('aria-label', `${teamName} roster, ${decadeLabel(state.decade)}: weight versus height`);

    const all = withBio(DATA);
    const x = d3.scaleLinear().domain(d3.extent(all, (r) => r.weight_lb)).nice().range([0, w]);
    const y = d3.scaleLinear().domain(d3.extent(all, (r) => r.height_in)).nice().range([h, 0]);
    const size = d3.scaleSqrt().domain([0, 35]).range([3, 15]);

    g.append('g').attr('class', 'grid').call(d3.axisLeft(y).ticks(6).tickSize(-w).tickFormat(''));
    g.append('g').attr('class', 'axis').attr('transform', `translate(0,${h})`).call(d3.axisBottom(x).ticks(7).tickFormat((v) => `${v}`));
    g.append('g').attr('class', 'axis').call(d3.axisLeft(y).ticks(6).tickFormat((v) => fmtHeight(v)));
    g.append('text').attr('class', 'value').attr('x', w).attr('y', h + 36).attr('text-anchor', 'end').text('Weight (lb) →');
    g.append('text').attr('class', 'value').attr('x', 0).attr('y', -2).attr('dy', '-0.2em').text('↑ Height');

    // deterministic small vertical jitter so same-height players don't hide each other
    const jitter = (r) => ((d3.sum([...r.player], (c) => c.charCodeAt(0)) % 7) - 3) * 0.09;
    const marks = [...rows].sort((a, b) => b.ppg - a.ppg);
    g.selectAll('.pt').data(marks).join('path')
        .attr('transform', (r) => `translate(${x(r.weight_lb)},${y(r.height_in + jitter(r))})`)
        .attr('d', (r) => d3.symbol(SHAPES[r.pos], Math.PI * size(r.ppg || 0) ** 2)())
        .style('fill', (r) => posVar(r.pos)).style('fill-opacity', 0.85)
        .style('stroke', 'var(--surface)').attr('stroke-width', 1.5)
        .on('mousemove', (e, r) => tip.show(`<b>${esc(r.player)}</b> · ${r.season}<br>${POS_NAME[r.pos]}<br>${fmtHeight(r.height_in)}, ${r.weight_lb} lb<br>${r.ppg} PPG in ${r.games} games`, e))
        .on('mouseleave', tip.hide);

    if (!rows.length) {
        g.append('text').attr('class', 'label').attr('x', w / 2).attr('y', h / 2).attr('text-anchor', 'middle')
            .text(`No ${teamName} player-seasons in the ${decadeLabel(state.decade)}.`);
    }
    legend('roster', POS, true);
}

/* ---------- 6. Small multiples ---------- */

function renderTrends() {
    const box = $('[data-chart="trends"]');
    const qualified = DATA.filter((r) => r.games >= 20);
    const bySeason = d3.groups(qualified, (r) => r.season).sort((a, b) => a[0] - b[0]);
    const defs = [
        { title: 'Height', fn: (rs) => d3.mean(withBio(rs), (r) => r.height_in), fmt: (v) => fmtHeight(v), axis: (v) => fmtHeight(v) },
        { title: 'Weight', fn: (rs) => d3.mean(withBio(rs), (r) => r.weight_lb), fmt: (v) => `${v.toFixed(1)} lb`, axis: (v) => `${v}` },
        { title: 'Field goal %', fn: (rs) => d3.mean(rs, (r) => r.fg_pct), fmt: d3.format('.1%'), axis: d3.format('.0%') },
        { title: 'Free throw %', fn: (rs) => d3.mean(rs, (r) => r.ft_pct), fmt: d3.format('.1%'), axis: d3.format('.0%') },
    ];
    d3.select(box).selectAll('.multiple').data(defs).join((enter) => {
        const m = enter.append('div').attr('class', 'multiple');
        m.append('h3');
        m.append('div').attr('class', 'plot');
        return m;
    }).each(function (def) {
        d3.select(this).select('h3').text(`Average ${def.title.toLowerCase()}`);
        const series = bySeason.map(([season, rs]) => ({ season, value: def.fn(rs) }));
        lineChart({
            target: this.querySelector('.plot'), series, height: 190, title: `League average ${def.title.toLowerCase()} by season`,
            yFormat: def.axis, tipFormat: (d) => `<b>${d.season}</b><br>${def.title}: ${def.fmt(d.value)}`,
        });
    });
}

/* ---------- controls ---------- */

function chips(target, options, getValue, onPick) {
    const box = d3.select(target);
    box.selectAll('button').data(options).join('button')
        .attr('type', 'button').attr('role', 'radio').text((o) => o.label)
        .attr('aria-checked', (o) => String(o.value === getValue()))
        .on('click', (e, o) => onPick(o.value));
}

function setDecade(d) {
    if (d === state.decade) return;
    state.decade = d;
    renderAll();
}

function renderControls() {
    chips('#decade-picker', DECADES.map((d) => ({ value: d, label: decadeLabel(d) })), () => state.decade, setDecade);
    chips('#talent-pos', [{ value: 'All', label: 'All' }, ...POS.map((p) => ({ value: p, label: p }))], () => state.talentPos,
        (v) => { state.talentPos = v; renderControls(); renderTalent(); writeHash(); });
    chips('#size-metric', Object.entries(METRICS).map(([value, m]) => ({ value, label: m.label })), () => state.metric,
        (v) => { state.metric = v; renderControls(); renderHeatmap(); writeHash(); });
}

function renderAll() {
    syncTeamSelect();
    renderControls();
    renderKpis();
    renderTalent();
    renderPositions();
    renderHeatmap();
    renderAge();
    renderRoster();
    renderTrends();
    writeHash();
}

function setThemeIcon() {
    $('#theme-toggle').textContent = document.documentElement.dataset.theme === 'dark' ? '☀' : '☾';
}

async function init() {
    if (!document.documentElement.dataset.theme) {
        document.documentElement.dataset.theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    setThemeIcon();
    SHAPES = { PG: d3.symbolCircle, SG: d3.symbolSquare, SF: d3.symbolTriangle, PF: d3.symbolDiamond, C: d3.symbolCross };
    readHash();

    try {
        DATA = (await d3.csv('data/players.csv')).map(parseRow);
    } catch (err) {
        const box = $('#alert');
        box.hidden = false;
        box.textContent = location.protocol === 'file:'
            ? 'Browsers block loading data from file:// pages. Start a local server (see README) and open http://localhost:8000.'
            : `Could not load data/players.csv (${err.message}).`;
        return;
    }
    $('#data-note').textContent = `${d3.format(',')(DATA.length)} player-seasons · ${d3.format(',')(uniquePlayers(DATA))} players`;

    ['talent', 'positions', 'heatmap'].forEach(attachTable);
    $('#team-select').addEventListener('change', (e) => { state.team = e.target.value; renderRoster(); writeHash(); });
    $('#theme-toggle').addEventListener('click', () => {
        const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
        document.documentElement.dataset.theme = next;
        try { localStorage.setItem('theme', next); } catch (e) { /* storage unavailable */ }
        setThemeIcon();
        renderAll();
    });
    window.addEventListener('hashchange', () => { readHash(); renderAll(); });

    let lastWidth = 0;
    new ResizeObserver(([entry]) => {
        const wNow = Math.round(entry.contentRect.width);
        if (Math.abs(wNow - lastWidth) < 8) return;
        lastWidth = wNow;
        clearTimeout(init.t);
        init.t = setTimeout(renderAll, 120);
    }).observe($('main'));

    renderAll();
}

document.addEventListener('DOMContentLoaded', init);
