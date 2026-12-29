import React from 'react';
import { formatStem, type Segment } from '../lib/tables';

export const DataTable: React.FC<{ header?: string[]; rows: string[][] }> = ({ header, rows }) => {
  const width = Math.max(header?.length ?? 0, ...rows.map((r) => r.length));
  const cell = 'border border-[#D1D1D6] px-2.5 py-1.5 align-top dark:border-[#48484A]';
  return (
    <div className="my-2 max-w-full overflow-x-auto">
      <table
        className="w-full border-collapse text-left text-[0.92em] leading-snug"
        style={width > 2 ? { minWidth: `${width * 8}rem` } : undefined}
      >
        {header && (
          <thead>
            <tr>
              {header.map((h, i) => (
                <th key={i} className={`${cell} bg-[#767680]/12 font-semibold`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {rows.map((row, r) => (
            <tr key={r}>
              {row.map((c, i) => (
                <td key={i} className={cell} colSpan={row.length === 1 ? width : 1}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

/** A question stem, with any table inside it drawn as a real table. */
export const RichStem: React.FC<{ text: string; className?: string }> = ({ text, className }) => {
  const segments: Segment[] = React.useMemo(() => formatStem(text), [text]);
  return (
    <div className={className}>
      {segments.map((s, i) =>
        s.type === 'table' ? (
          <DataTable key={i} header={s.header} rows={s.rows} />
        ) : (
          <p key={i} className="whitespace-pre-line">
            {s.text}
          </p>
        )
      )}
    </div>
  );
};
