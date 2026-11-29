/** Bằng chứng ô lỗi (GET /analyses/:analysisRunId/evidence-samples) — hàm thuần. */
import { ValidationError } from '../../shared/domain/errors';
import type { CellEvidenceSampleKind, CellEvidenceSampleRecord } from './analysis.types';
import { truncateChars } from './pii-mask.util';

export interface EvidenceSampleItem {
  findingId: string;
  kind: CellEvidenceSampleKind;
  column: string;
  /** Đếm từ 0 trên các dòng dữ liệu, không tính dòng tiêu đề. */
  rowIndex: number;
  reason: string | null;
  /** Chỉ là dạng mẫu hoặc giá trị đã che; không bao giờ là giá trị gốc. */
  valueMasked: string | null;
}

const KIND_BY_CODE: Record<string, CellEvidenceSampleKind> = {
  '01': 'missing',
  '02': 'duplicate',
  '03': 'invalid_type',
  '04': 'outlier',
};

/** `DQ-01:Email` → `{ kind: 'missing', column: 'Email' }`; DQ-02 là lỗi cả dòng nên không kèm cột. */
export function parseFindingId(findingId: string): { kind: CellEvidenceSampleKind; column: string } {
  const match = /^DQ-(0[1-4])(?::(.+))?$/i.exec(findingId);
  const kind = match ? KIND_BY_CODE[match[1] ?? ''] : undefined;
  if (!match || !kind) throw new ValidationError('Finding không có evidence samples được hỗ trợ');
  const column = match[2];
  if (kind === 'duplicate') {
    if (column && column !== '__row__') {
      throw new ValidationError('Finding dòng trùng không khớp cột evidence');
    }
    return { kind, column: '__row__' };
  }
  if (!column) throw new ValidationError('Finding cần kèm mã cột để lọc evidence');
  return { kind, column };
}

function toFindingId(kind: CellEvidenceSampleKind, column: string): string {
  switch (kind) {
    case 'missing':
      return `DQ-01:${column}`;
    case 'duplicate':
      return 'DQ-02';
    case 'invalid_type':
      return `DQ-03:${column}`;
    case 'outlier':
      return `DQ-04:${column}`;
  }
}

/** `value_masked` cũ có thể còn giá trị không phải PII ⇒ đổi về dạng mẫu lần nữa ở biên API. */
function safeValue(value: string | null | undefined): string | null {
  if (value == null) return null;
  if (value === '' || value === '***') return value;
  const shape = Array.from(value, (ch) => {
    if (/\p{Lu}/u.test(ch)) return 'A';
    if (/\p{L}/u.test(ch)) return 'a';
    if (/\p{N}/u.test(ch)) return 'd';
    if (/\s/u.test(ch)) return ' ';
    return '*';
  }).join('');
  return `Mẫu: ${truncateChars(shape)}`;
}

export function toEvidenceSampleItem(row: CellEvidenceSampleRecord): EvidenceSampleItem {
  return {
    findingId: toFindingId(row.kind, row.column),
    kind: row.kind,
    column: row.column,
    rowIndex: row.rowIndex,
    reason: row.reason ?? null,
    valueMasked: safeValue(row.valueMasked),
  };
}
