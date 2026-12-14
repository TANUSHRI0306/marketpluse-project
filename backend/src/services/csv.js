export const MAX_CSV_BYTES = 1_000_000;
export const MAX_CSV_ROWS = 500;
const MAX_CELL_CHARACTERS = 8_000;
const MAX_COLUMNS = 24;

export class CsvInputError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CsvInputError';
  }
}

export function parseCsv(text) {
  if (typeof text !== 'string' || !text.trim()) throw new CsvInputError('Choose a non-empty CSV file.');
  if (Buffer.byteLength(text, 'utf8') > MAX_CSV_BYTES) throw new CsvInputError('CSV files must be 1 MB or smaller.');

  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  let afterQuote = false;
  let rowHasContent = false;

  const pushCell = () => {
    if (cell.length > MAX_CELL_CHARACTERS) throw new CsvInputError('A CSV cell exceeds the 8,000 character limit.');
    row.push(cell);
    if (row.length > MAX_COLUMNS) throw new CsvInputError('CSV files may contain no more than 24 columns.');
    cell = '';
    afterQuote = false;
  };
  const pushRow = () => {
    pushCell();
    if (row.some((value) => value.trim() !== '')) {
      rows.push(row);
      if (rows.length > MAX_CSV_ROWS + 1) throw new CsvInputError('CSV files may contain no more than 500 data rows.');
    }
    row = [];
    rowHasContent = false;
  };

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (inQuotes) {
      if (character === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          inQuotes = false;
          afterQuote = true;
        }
      } else {
        cell += character;
      }
      rowHasContent = true;
      if (cell.length > MAX_CELL_CHARACTERS) throw new CsvInputError('A CSV cell exceeds the 8,000 character limit.');
      continue;
    }

    if (afterQuote) {
      if (character === ',') {
        pushCell();
        rowHasContent = true;
      } else if (character === '\r' || character === '\n') {
        pushRow();
        if (character === '\r' && text[index + 1] === '\n') index += 1;
      } else if (character !== ' ' && character !== '\t') {
        throw new CsvInputError('CSV contains unexpected characters after a quoted cell.');
      }
      continue;
    }

    if (character === '"') {
      if (cell.length !== 0) throw new CsvInputError('CSV contains a quote inside an unquoted cell.');
      inQuotes = true;
      rowHasContent = true;
    } else if (character === ',') {
      pushCell();
      rowHasContent = true;
    } else if (character === '\r' || character === '\n') {
      pushRow();
      if (character === '\r' && text[index + 1] === '\n') index += 1;
    } else {
      cell += character;
      rowHasContent = true;
      if (cell.length > MAX_CELL_CHARACTERS) throw new CsvInputError('A CSV cell exceeds the 8,000 character limit.');
    }
  }

  if (inQuotes) throw new CsvInputError('CSV contains an unterminated quoted cell.');
  if (rowHasContent || cell.length || row.length || afterQuote) pushRow();
  if (rows.length < 1) throw new CsvInputError('CSV must include a header row.');
  return rows;
}

export function validateHeaders(headerCells, allowedHeaders, requiredHeaders) {
  const headers = headerCells.map((value, index) => (index === 0 ? value.replace(/^\uFEFF/, '') : value).trim());
  if (headers.some((header) => !header)) return { error: 'CSV headers must not be empty.' };
  const normalized = headers.map((header) => header.toLowerCase());
  if (new Set(normalized).size !== normalized.length) return { error: 'CSV contains duplicate headers.' };
  if (headers.some((header) => !allowedHeaders.includes(header))) return { error: 'CSV contains an unsupported header for this entity.' };
  if (requiredHeaders.some((header) => !headers.includes(header))) return { error: 'CSV is missing one or more required headers.' };
  return { headers };
}

export function csvCell(value) {
  let text = value == null ? '' : String(value);
  if (/^(?:[\t\r\n]|[ \t\r\n]*[=+\-@])/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function csvRow(values) {
  return `${values.map(csvCell).join(',')}\r\n`;
}
