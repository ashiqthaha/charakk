import {closeSync, constants, fstatSync, openSync, readSync} from 'node:fs';

const maxBytes = 64 * 1024;
const maxRows = 366;

function readFile(path) {
  // Bound the read even if the file grows between stat and read.
  const fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > maxBytes) throw Error();
    const buffer = Buffer.alloc(maxBytes + 1);
    let size = 0;
    while (size <= maxBytes) {
      const count = readSync(fd, buffer, size, buffer.length - size);
      if (!count) break;
      size += count;
    }
    if (size > maxBytes) throw Error();
    return buffer.toString('utf8', 0, size);
  } finally {
    closeSync(fd);
  }
}

function validDay(day) {
  return /^[1-9]\d{3}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(Date.parse(day)) && new Date(day).toISOString().startsWith(day);
}

export function preview(input, cutoff) {
  if (!validDay(cutoff)) throw Error('Choose a replay cutoff in YYYY-MM-DD format.');
  const [sourceLine, asOfLine, symbolLine, header, ...rows] = input.replace(/\r?\n$/, '').split(/\r?\n/);
  const source = /^source,([A-Za-z0-9][A-Za-z0-9._-]{0,47})$/.exec(sourceLine)?.[1];
  const asOf = /^asOf,(.+)$/.exec(asOfLine)?.[1];
  const symbol = /^symbol,([A-Z][A-Z0-9.-]{0,11})$/.exec(symbolLine)?.[1];
  if (!source || !symbol || !validDay(asOf) || asOf > new Date().toISOString().slice(0, 10))
    throw Error('Check source, symbol and asOf (through today UTC).');
  if (cutoff > asOf) throw Error('Cutoff exceeds file asOf.');
  if (header !== 'date,open,high,low,close' || !rows.length || rows.length > maxRows)
    throw Error('Expected the daily header and 1–366 rows.');

  const bars = [];
  let previous = '';
  for (const [index, row] of rows.entries()) {
    const [date, ...prices] = row.split(',');
    if (!validDay(date) || date <= previous || date > asOf)
      throw Error('Invalid, unordered or out-of-range date on line ' + (index + 5));
    previous = date;
    if (prices.length !== 4 || !prices.every(p => /^[1-9]\d{0,7}$/.test(p)))
      throw Error('Expected four positive integer cent amounts on line ' + (index + 5));
    const [open, high, low, close] = prices.map(Number);
    if (low > Math.min(open, close) || high < Math.max(open, close))
      throw Error('Inconsistent daily range on line ' + (index + 5));
    if (date <= cutoff) bars.push({date, open, high, low, close});
  }
  if (!bars.length) throw Error('No session available by the cutoff.');
  return {mode: 'Simulation / daily replay', source, asOf, symbol, cutoff, unit: 'cents', bars};
}

if (import.meta.main) {
  try {
    const [file, flag, cutoff] = process.argv.slice(2);
    if (process.argv.length !== 5 || flag !== '--through')
      throw Error('Usage: node ops/daily-replay.mjs FILE --through YYYY-MM-DD');
    let input;
    try {
      input = readFile(file);
    } catch {
      throw Error('Supply a readable regular file of at most 64 KiB.');
    }
    console.log(JSON.stringify(preview(input, cutoff), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
