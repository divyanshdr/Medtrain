import { splitTables } from './tables';

export interface FormattedBlock {
  type: 'heading' | 'paragraph' | 'bullet' | 'table';
  text: string;
  header?: string[];
  rows?: string[][];
}

export function cleanArtifactText(raw: string): string {
  return raw
    .replace(/\{\{caption_text\}\}/g, '')
    .replace(/\s+\.\.\.\s*\(content truncated\)/gi, ' …')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function parseExplanationBlocks(raw?: string): FormattedBlock[] {
  if (!raw) return [];
  // Find tables before cleaning: cleaning collapses the spaces that separate columns
  const source = raw
    .trim()
    .replace(/^Correct Answer\s*:[^\n]*\n?/i, '')
    .replace(/^Explanation\s*:?\s*\n?/i, '');

  const blocks: FormattedBlock[] = [];

  for (const segment of splitTables(source)) {
    if (segment.type === 'table') {
      blocks.push({
        type: 'table',
        text: '',
        header: segment.header?.map(cleanArtifactText),
        rows: segment.rows.map((r) => r.map(cleanArtifactText)),
      });
      continue;
    }
    const lines = cleanArtifactText(segment.text).split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      // Split inline bullet chains when OCR packed multiple bullets on one line
      if (trimmed.startsWith('•') || trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
        const bulletText = trimmed.replace(/^[•\-*]\s*/, '').trim();
        if (bulletText) blocks.push({ type: 'bullet', text: bulletText });
      } else if (trimmed.length < 72 && /:\s*$/.test(trimmed)) {
        blocks.push({ type: 'heading', text: trimmed.replace(/:$/, '') });
      } else {
        blocks.push({ type: 'paragraph', text: trimmed });
      }
    }
  }
  return blocks;
}

/**
 * Returns only unique per-option rationale entries that aren't just copies of the main explanation.
 */
export function getUniqueWhyWrong(
  whyMap: Record<string, string | null> | undefined,
  explanation: string | undefined,
  correctOption: string
): Array<{ option: string; text: string }> {
  if (!whyMap) return [];
  const expNorm = cleanArtifactText(explanation || '').toLowerCase().slice(0, 120);
  const unique: Array<{ option: string; text: string }> = [];

  const seenBodies = new Set<string>();
  for (const [opt, raw] of Object.entries(whyMap)) {
    if (opt.toUpperCase() === correctOption.toUpperCase()) continue;
    if (!raw || typeof raw !== 'string') continue;
    const cleaned = cleanArtifactText(raw);
    if (!cleaned) continue;
    const probe = cleaned.toLowerCase().slice(0, 90);
    // Skip if identical substring of the main explanation already shown directly above
    if (expNorm && (expNorm.includes(probe.slice(0, 50)) || cleaned.toLowerCase().includes(expNorm.slice(0, 50)))) {
      continue;
    }
    if (seenBodies.has(probe)) continue;
    seenBodies.add(probe);
    unique.push({ option: opt.toUpperCase(), text: cleaned });
  }
  return unique;
}
