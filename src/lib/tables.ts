/**
 * Question banks extracted from PDFs store tables as plain text: "a | b | c" lines,
 * space-aligned columns, or one-line "match the following" lists. These helpers turn
 * that text back into tables at render time, so banks already imported are fixed too.
 */
export type Segment =
  | { type: 'text'; text: string }
  | { type: 'table'; header?: string[]; rows: string[][] };

const BULLET = /^\s*(•|[-*–]\s)/;
const STOP = /^\s*(why (the )?other|option [a-f]\b|correct |explanation\b)/i;
const MARKED = /^\(?([a-h]|[ivx]{1,4}|[A-H]|\d{1,2})[.)]/;

type Kind = 'pipe' | 'gap';

function lineKind(line: string): Kind | null {
  if (BULLET.test(line)) return null;
  if (line.includes('|') && line.split('|').some((c) => c.trim())) return 'pipe';
  return /\S(\t| {3,})\S/.test(line) ? 'gap' : null;
}

function cellsOf(line: string, kind: Kind): string[] {
  if (kind === 'gap') return line.trim().split(/\t| {3,}/).map((c) => c.trim()).filter(Boolean);
  return line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
}

/** A wrapped second line of the previous row ("glucose | levels"). */
function isWrap(cells: string[]): boolean {
  return cells.every(
    (c) => !c || (/^[a-z(]/.test(c) && !MARKED.test(c) && !/^[a-z]{1,2}[A-Z]/.test(c))
  );
}

function buildTable(lines: string[], kind: Kind): Segment {
  const rows: string[][] = [];
  let separator = false;
  for (const line of lines) {
    if (/^[\s|:-]+$/.test(line)) {
      separator = true;
      continue;
    }
    const prev = rows[rows.length - 1];
    if (lineKind(line) !== kind) {
      // Text with no column marker: keep it on its own full-width row rather than guess a cell
      if (prev && prev.length === 1) prev[0] += ` ${line.trim()}`;
      else rows.push([line.trim()]);
      continue;
    }
    const cells = cellsOf(line, kind);
    const indented = kind === 'gap' && /^ {3,}/.test(line);
    if (prev && prev.length > 1 && cells.length <= prev.length && (indented || isWrap(cells))) {
      const offset = indented ? prev.length - cells.length : 0;
      cells.forEach((c, i) => {
        if (!c) return;
        const at = i + offset;
        const glue = c.length <= 2 && /[a-z]$/.test(prev[at]) && /^[a-z]+$/.test(c) ? '' : ' ';
        prev[at] = prev[at] ? `${prev[at]}${glue}${c}` : c;
      });
    } else {
      // A wrapped last cell can be printed just above its own row
      const columns = rows[0]?.length ?? 0;
      if (prev?.length === 1 && MARKED.test(prev[0]) && columns > 2 && cells.length === columns - 1) {
        cells.push(rows.pop()![0]);
      }
      rows.push(cells);
    }
  }
  const width = Math.max(2, ...rows.map((r) => r.length));
  const full = rows.map((r) =>
    r.length === 1 ? r : [...r, ...Array<string>(width - r.length).fill('')]
  );
  const first = full[0];
  const hasHeader =
    full.length > 1 &&
    first.length > 1 &&
    (separator || first.every((c) => c.length < 60 && !/\d|\.$/.test(c) && !MARKED.test(c)));
  return hasHeader
    ? { type: 'table', header: first, rows: full.slice(1) }
    : { type: 'table', rows: full };
}

export function splitTables(raw: string): Segment[] {
  const lines = raw.split(/\r?\n/);
  const out: Segment[] = [];
  let text: string[] = [];
  const flush = () => {
    if (text.join('').trim()) out.push({ type: 'text', text: text.join('\n') });
    text = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const kind = lineKind(lines[i]);
    if (!kind) {
      text.push(lines[i]);
      continue;
    }
    let end = i;
    let count = 1;
    for (let j = i + 1; j < lines.length && j - end <= 5; j++) {
      const l = lines[j];
      if (!l.trim() || BULLET.test(l) || STOP.test(l)) break;
      if (lineKind(l) === kind) {
        end = j;
        count++;
      }
    }
    if (count < 2) {
      text.push(lines[i]);
      continue;
    }
    flush();
    out.push(buildTable(lines.slice(i, end + 1), kind));
    i = end;
  }
  flush();
  return out;
}

// ---------------------------------------------------------------------------
// Question stems
// ---------------------------------------------------------------------------

const words = (s: string): string[] =>
  s.replace(/\.\.\.\s*\(content truncated\)/g, ' ').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
// Letters rather than words: extraction often splits a word ("Thrombasthen ia")
const bag = (s: string) => Array.from(words(s).join('')).sort().join('');
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

const segmentText = (s: Segment): string =>
  s.type === 'text' ? s.text : [...(s.header ?? []), ...s.rows.flat()].join(' ');

/** Drop the flattened copy of a table that the source repeats just before the real one. */
function dropFlatCopy(segments: Segment[]): Segment[] {
  return segments.map((seg, i) => {
    const next = segments[i + 1];
    if (seg.type !== 'text' || next?.type !== 'table') return seg;
    const target = bag(segmentText(next));
    const starts = [0, ...Array.from(seg.text.matchAll(/\s+/g), (m) => m.index! + m[0].length)];
    const at = starts.find((p) => bag(seg.text.slice(p)) === target);
    return at === undefined ? seg : { type: 'text', text: seg.text.slice(0, at).trim() };
  });
}

/** Sometimes the first line is "intro + flat copy + first heading | second heading". */
function splitFirstCell(segments: Segment[]): Segment[] {
  const [seg, ...rest] = segments;
  if (seg?.type !== 'table') return segments;
  const head = seg.header ?? seg.rows[0];
  const others = [...head.slice(1), ...(seg.header ? seg.rows : seg.rows.slice(1)).flat()].join(' ');
  const cell = head[0];
  const starts = Array.from(cell.matchAll(/\s+/g), (m) => m.index! + m[0].length);
  for (let k = starts.length - 1; k >= 0; k--) {
    const target = bag(`${cell.slice(starts[k])} ${others}`);
    const at = starts.find((p) => p < starts[k] && bag(cell.slice(p, starts[k])) === target);
    if (at === undefined) continue;
    const first = [cell.slice(starts[k]), ...head.slice(1)];
    const table: Segment = seg.header
      ? { ...seg, header: first }
      : { ...seg, rows: [first, ...seg.rows.slice(1)] };
    return [{ type: 'text', text: cell.slice(0, at).trim() }, table, ...rest];
  }
  return segments;
}

/** A last "iii) …" line with no partner belongs inside the table above it. */
function keepTrailingItem(segments: Segment[]): Segment[] {
  const last = segments[segments.length - 1];
  const table = segments[segments.length - 2];
  if (table?.type !== 'table' || last.type !== 'text') return segments;
  const tail = last.text.trim();
  if (/^[a-z][^\n?:.]{0,30}$/.test(tail)) {
    // The end of a wrapped final cell ("… stress in / adults")
    const rows = table.rows.map((r) => [...r]);
    const row = rows[rows.length - 1];
    let at = row.length - 1;
    while (at > 0 && !row[at]) at--;
    const wrapped = row.findIndex((c) => /\b(in|of|and|or|the|to|with)$/.test(c));
    row[wrapped >= 0 ? wrapped : at] += ` ${tail}`;
    return [...segments.slice(0, -2), { ...table, rows }];
  }
  if (!MARKED.test(tail)) return segments;
  return [...segments.slice(0, -2), { ...table, rows: [...table.rows, [last.text.trim()]] }];
}

interface Marker {
  pos: number;
  family: string;
  value: number;
}

const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'];

function findMarkers(text: string): Marker[] {
  const out: Marker[] = [];
  const re = /(?<=^|\s)(\(?)(10|[1-9]|viii|vii|vi|iv|ix|iii|ii|[a-hivx]|[A-HIVX])([.)])(?=\s|$|[A-Z])/g;
  for (const m of text.matchAll(re)) {
    const [, open, label, punct] = m;
    const add = (cls: string, value: number) =>
      out.push({ pos: m.index!, family: `${cls}${open}${punct}`, value });
    if (/^\d+$/.test(label)) add('num', Number(label));
    else if (/^[a-h]$/.test(label)) add('low', label.charCodeAt(0) - 96);
    else if (/^[A-H]$/.test(label)) add('up', label.charCodeAt(0) - 64);
    const r = ROMAN.indexOf(label.toLowerCase());
    if (r >= 0) add(label === label.toLowerCase() ? 'rom' : 'ROM', r + 1);
  }
  return out;
}

/** The two longest 1,2,3… marker runs, ordered by where they start. */
function markerRuns(text: string): Marker[][] {
  const markers = findMarkers(text);
  const runs = Array.from(new Set(markers.map((m) => m.family))).map((family) => {
    const run: Marker[] = [];
    for (const m of markers) {
      if (m.family !== family) continue;
      // A stray "1." in the scenario ("greater than 1.") is not where the list starts
      if (m.value === 1 && run.length === 1) run[0] = m;
      else if (m.value === run.length + 1) run.push(m);
    }
    return run;
  });
  const best: Marker[][] = [];
  for (const run of runs.filter((r) => r.length > 1).sort((a, b) => b.length - a.length)) {
    if (best.length < 2 && !run.some((m) => best.flat().some((o) => o.pos === m.pos))) best.push(run);
  }
  return best.sort((a, b) => a[0].pos - b[0].pos);
}

function parseMatchList(raw: string): Segment[] | null {
  let runs = markerRuns(raw);
  if (runs.length === 0) return null;
  const start = runs[0][0].pos;
  let body = raw.slice(start);
  let intro = raw.slice(0, start).trim();
  let header: string[] | undefined;

  // Many stems hold the list twice: once flattened, then again with column spacing
  const families = runs.map((r) => r[0].family);
  const again = findMarkers(body).find(
    (m) =>
      m.value === 1 &&
      families.includes(m.family) &&
      m.pos > runs[families.indexOf(m.family)][0].pos - start
  );
  if (again) {
    const first = body.slice(0, again.pos);
    const second = body.slice(again.pos);
    // The second copy may be wrapped or cut off, leaving word fragments but nothing new
    const have = words(first).join('');
    const extra = words(second).filter((w) => !have.includes(w));
    if (extra.length <= 1 && second.length >= first.length * 0.4) {
      body = first;
      const lastAt = Math.max(...markerRuns(first).flat().map((m) => m.pos));
      const tail = first.slice(lastAt);
      // The column headings sit between the two copies, and also end the intro
      const flat = squash(tail);
      const lead = squash(intro);
      const cut = Array.from(flat.matchAll(/ /g), (m) => m.index! + 1).find((p) => {
        const h = flat.slice(p);
        return h.includes(' ') && lead.endsWith(h);
      });
      if (cut !== undefined) {
        const heading = flat.slice(cut);
        intro = lead.slice(0, -heading.length).trim();
        body = first.slice(0, lastAt) + flat.slice(0, cut);
        const gap = /\S {3,}\S/.exec(tail);
        const right = gap ? squash(tail.slice(gap.index + 1)) : '';
        const left = right && heading.endsWith(right) ? heading.slice(0, -right.length).trim() : '';
        if (left) header = [left, right];
        else intro = `${intro}\n${heading}`;
      }
    }
  }

  runs = markerRuns(body);
  if (runs.length === 0) return null;
  const marks = runs
    .flatMap((run, col) => run.map((m) => ({ pos: m.pos, col })))
    .sort((a, b) => a.pos - b.pos);
  const items = marks.map((m, i) => ({
    col: m.col,
    text: squash(body.slice(m.pos, marks[i + 1]?.pos ?? body.length)),
  }));

  if (runs.length === 2 && runs[0].length > 2 && items.every((it) => !/^\S+$/.test(it.text))) {
    const n = runs[0].length;
    const shape = items.map((it) => it.col).join('');
    const alternating = shape === '01'.repeat(n);
    const blocked = shape === '0'.repeat(n) + '1'.repeat(runs[1].length);
    if (alternating || blocked) {
      const [a, b] = [0, 1].map((c) => items.filter((it) => it.col === c).map((it) => it.text));
      const rows = Array.from({ length: Math.max(a.length, b.length) }, (_, i) => [
        a[i] ?? '',
        b[i] ?? '',
      ]);
      return [
        { type: 'text', text: intro },
        { type: 'table', header, rows },
      ];
    }
  }
  // Not safely two columns: one item per line is still readable
  const list = [header?.join(' / '), ...items.map((it) => it.text)].filter(Boolean).join('\n');
  return [{ type: 'text', text: `${intro}\n${list}` }];
}

/** The wrapped layout did not come apart cleanly: a flat copy or a jumbled cell remains. */
function isMessy(segments: Segment[]): boolean {
  return segments.some((s) =>
    s.type === 'table'
      ? [...(s.header ?? []), ...s.rows.flat()].some((c) => c.length > 170)
      : /(^|\s)1[.)]\s.*\s2[.)]\s/.test(s.text)
  );
}

export function formatStem(raw: string): Segment[] {
  const original: Segment[] = [{ type: 'text', text: raw }];
  let segments = splitTables(raw);
  const tabled = segments.some((s) => s.type === 'table');
  // Trailing item first, so it counts when matching the flat copy against the table
  if (tabled) segments = dropFlatCopy(splitFirstCell(keepTrailingItem(segments)));
  if (/\bmatch|\bcolumn/i.test(raw) && (!tabled || isMessy(segments))) {
    const list = parseMatchList(raw);
    if (list && (!tabled || list.some((s) => s.type === 'table'))) segments = list;
  }

  // Never lose wording: fall back to the source text if any word went missing
  const shown = new Set(words(segments.map(segmentText).join(' ')));
  const glued = squash(segments.map(segmentText).join(' ')).toLowerCase();
  const joined = glued.replace(/\s+/g, '');
  return words(raw).every((w) => shown.has(w) || joined.includes(w)) ? segments : original;
}
