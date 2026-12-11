/*
  SJSON Parser for JBeam documents
  Copyright (c) BeamNG GmbH under MIT License.
  Standalone desktop & browser SJSON parser with source-span metadata.
*/

class SJSONException extends Error {
  constructor(message, range) {
    super(`${message} near ${range[0]}:${range[1]}`);
    this.range = range;
  }
}

// range is [lineStart, colStart, lineEnd, colEnd]
function rangeInRange(range1, range2) {
  return (
    range1 &&
    range2 &&
    range1[0] >= range2[0] &&
    range1[2] <= range2[2] &&
    range1[1] >= range2[1] &&
    range1[3] <= range2[3]
  );
}

// range is [lineStart, colStart, lineEnd, colEnd]
function cursorInRange(line, position, range) {
  if (line < range[0] || line > range[2]) {
    return false;
  }
  if (line === range[0] && position < range[1]) {
    return false;
  }
  if (line === range[2] && position > range[3]) {
    return false;
  }
  return true;
}

function getMetaForCurBundle(dataBundle, line, position) {
  let lineData = dataBundle.lineData;

  if (!lineData || line < 0 || position < 0) {
    return [];
  }
  if (line >= lineData.length || !lineData[line] || line < 0) {
    return [];
  }
  const metaDataForLine = lineData[line].filter((item) =>
    cursorInRange(line, position, item.range)
  );
  metaDataForLine.sort((a, b) => b.depth - a.depth);
  return metaDataForLine;
}

function getPreviousMeta(dataBundle, meta) {
  if (!dataBundle.metaData || !meta || meta.id <= 0 || !dataBundle.metaData[meta.id - 1])
    return null;
  return dataBundle.metaData[meta.id - 1];
}

const helperFunctions = {
  rangeInRange,
  cursorInRange,
  getMetaForCurBundle,
  getPreviousMeta
};

function decodeWithMeta(s, origin = 'source.jbeam', cyclicDependencies = true) {
  if (typeof s !== 'string') s = String(s ?? '');
  let lineNumber = 0;
  let columnNumber = 0;
  let errors = [];
  let warnings = [];
  let metaData = [];

  const escapes = {
    t: '\t',
    n: '\n',
    f: '\f',
    r: '\r',
    b: '\b',
    '"': '"',
    '\\': '\\',
    '/': '/',
    '\n': '\n',
    9: '\t',
    0: '\r'
  };

  let i = 0;
  // Strip UTF-8 BOM if present so BOM-prefixed BeamNG files parse cleanly
  if (s.length > 0 && s.charCodeAt(0) === 0xfeff) {
    i = 1;
  }

  function jsonError(
    msg,
    startLineNumber = lineNumber,
    startColumnNumber = columnNumber,
    endLineNumber = lineNumber,
    endColumnNumber = columnNumber
  ) {
    errors.push({
      message: msg,
      range: [startLineNumber, startColumnNumber, endLineNumber, endColumnNumber]
    });
  }

  function jsonWarning(
    msg,
    startLineNumber = lineNumber,
    startColumnNumber = columnNumber,
    endLineNumber = lineNumber,
    endColumnNumber = columnNumber
  ) {
    warnings.push({
      message: msg,
      range: [startLineNumber, startColumnNumber, endLineNumber, endColumnNumber]
    });
  }

  function addMetadata(data) {
    metaData.push(data);
    data.id = metaData.length - 1;
  }

  function setNonEnumerableMeta(target, meta) {
    Object.defineProperty(target, '__meta', {
      value: meta,
      enumerable: false,
      writable: true,
      configurable: true
    });
  }

  function skipWhiteSpace(depth) {
    while (i < s.length) {
      const ch = s[i];
      if (ch === '\n') {
        lineNumber++;
        i++;
        columnNumber = 0;
        continue;
      }
      if (ch <= ' ' || ch === ',') {
        i++;
        columnNumber++;
        continue;
      }
      if (ch === '/') {
        if (s[i + 1] === '/') {
          // Single-line comment
          i += 2;
          columnNumber += 2;
          let commentMeta = {
            type: 'comment',
            range: [lineNumber, columnNumber, 0, 0],
            depth: depth
          };
          addMetadata(commentMeta);
          let commentStart = i;
          while (i < s.length && s[i] !== '\n') {
            i++;
            columnNumber++;
          }
          commentMeta.range[2] = lineNumber;
          commentMeta.range[3] = columnNumber;
          commentMeta.comment = s.slice(commentStart, i).replace(/\r/g, '');
          continue;
        } else if (s[i + 1] === '*') {
          // Multi-line comment
          const startL = lineNumber;
          const startC = columnNumber;
          i += 2;
          columnNumber += 2;
          let commentMeta = {
            type: 'comment',
            range: [lineNumber, columnNumber, 0, 0],
            depth: depth
          };
          addMetadata(commentMeta);
          let commentStart = i;
          while (i < s.length && !(s[i] === '*' && s[i + 1] === '/')) {
            if (s[i] === '\n') {
              lineNumber++;
              columnNumber = 0;
              i++;
            } else {
              i++;
              columnNumber++;
            }
          }
          commentMeta.comment = s.slice(commentStart, i).replace(/\r/g, '');
          if (i >= s.length) {
            commentMeta.range[2] = lineNumber;
            commentMeta.range[3] = columnNumber;
            jsonError('Unterminated comment', startL, startC, lineNumber, columnNumber);
            return;
          }
          i += 2; // Skip '*/'
          columnNumber += 2;
          commentMeta.range[2] = lineNumber;
          commentMeta.range[3] = columnNumber;
          continue;
        } else {
          break;
        }
      }
      break;
    }
  }

  function readString() {
    const startLine = lineNumber;
    const startCol = columnNumber;
    let result = '';
    i++; // Skip initial quote
    columnNumber++;
    let chunkStart = i;
    while (i < s.length) {
      const ch = s[i];
      if (ch === '"') {
        result += s.slice(chunkStart, i);
        i++; // Skip ending quote
        columnNumber++;
        return result;
      }
      if (ch === '\n') {
        // Recover at end of line without consuming the newline
        result += s.slice(chunkStart, i).replace(/\r$/, '');
        jsonError(
          'Unterminated string (missing closing quote)',
          startLine,
          startCol,
          lineNumber,
          columnNumber
        );
        return result;
      }
      if (ch === '\\') {
        result += s.slice(chunkStart, i);
        if (i + 1 >= s.length) {
          i++;
          columnNumber++;
          chunkStart = i;
          break;
        }
        const next = s[i + 1];
        if (next === 'u') {
          const hex = s.slice(i + 2, i + 6);
          if (/^[0-9a-fA-F]{4}$/.test(hex)) {
            result += String.fromCharCode(parseInt(hex, 16));
            i += 6;
            columnNumber += 6;
          } else {
            result += 'u';
            i += 2;
            columnNumber += 2;
          }
        } else if (next === '\n') {
          result += '\n';
          i += 2;
          lineNumber++;
          columnNumber = 0;
        } else {
          result += Object.prototype.hasOwnProperty.call(escapes, next) ? escapes[next] : next;
          i += 2;
          columnNumber += 2;
        }
        chunkStart = i;
        continue;
      }
      i++;
      columnNumber++;
    }
    result += s.slice(chunkStart, i);
    jsonError('Unterminated string', startLine, startCol, lineNumber, columnNumber);
    return result;
  }

  function isBareDelimiter(idx) {
    if (idx >= s.length) return true;
    const c = s.charCodeAt(idx);
    if (
      c <= 32 ||
      c === 44 ||
      c === 93 ||
      c === 125 ||
      c === 91 ||
      c === 123 ||
      c === 58 ||
      c === 61 ||
      c === 34
    ) {
      return true;
    }
    if (c === 47) {
      // '/'
      const n = s.charCodeAt(idx + 1);
      if (n === 47 || n === 42) return true;
    }
    return false;
  }

  function readBare() {
    const start = i;
    const startLine = lineNumber;
    const startCol = columnNumber;
    while (!isBareDelimiter(i)) {
      i++;
      columnNumber++;
    }
    const word = s.slice(start, i);
    if (word.length === 0) {
      const bad = s[i];
      i++;
      columnNumber++;
      jsonError(`Unexpected character '${bad}'`, startLine, startCol, lineNumber, columnNumber);
      return null;
    }
    if (word === 'true') return true;
    if (word === 'false') return false;
    if (word === 'null') return null;
    if (/^[+-]?(?:inf|infinity)$/i.test(word)) {
      return word[0] === '-' ? -Infinity : Infinity;
    }
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(word)) {
      return Number(word);
    }
    jsonError(
      `Unexpected token '${word}' (strings need double quotes)`,
      startLine,
      startCol,
      lineNumber,
      columnNumber
    );
    return word;
  }

  function parseValue(parentMeta, depth) {
    skipWhiteSpace(depth);
    if (i >= s.length) {
      jsonError('Unexpected end of input');
      return null;
    }
    const ch = s[i];

    if (ch === '"') return readString();
    if (ch === '{') return parseObject(parentMeta, depth);
    if (ch === '[') return parseArray(parentMeta, depth);

    return readBare();
  }

  function parseArray(parentMeta, depth) {
    const arr = [];
    let meta = { type: 'array', range: [lineNumber, columnNumber, 0, 0], depth: depth };
    if (cyclicDependencies) {
      meta.parent = parentMeta;
    }
    addMetadata(meta);
    i++; // skip '['
    columnNumber++;
    depth++;
    skipWhiteSpace(depth);
    while (i < s.length && s[i] !== ']') {
      if (s[i] === '}') {
        jsonError(
          "Mismatched '}' — expected ']'",
          lineNumber,
          columnNumber,
          lineNumber,
          columnNumber + 1
        );
        break;
      }
      let valueMeta = { type: 'value', range: [lineNumber, columnNumber, 0, 0], depth: depth };
      if (cyclicDependencies) {
        valueMeta.parent = meta;
      }
      addMetadata(valueMeta);

      const val = parseValue(meta, depth + 1);
      arr.push(val);
      valueMeta.range[2] = lineNumber;
      valueMeta.range[3] = columnNumber;
      valueMeta.value = val;

      skipWhiteSpace(depth);
      if (s[i] === ',') {
        i++;
        columnNumber++;
        skipWhiteSpace(depth);
      }
    }
    if (s[i] === ']') {
      i++; // skip ']'
      columnNumber++;
    } else if (i >= s.length) {
      jsonError("Unclosed '['", meta.range[0], meta.range[1], lineNumber, columnNumber);
    }
    meta.range[2] = lineNumber;
    meta.range[3] = columnNumber;
    if (cyclicDependencies) {
      meta.obj = arr;
    }
    setNonEnumerableMeta(arr, meta);
    return arr;
  }

  function parseObject(parentMeta, depth, isOuterMostObject = false) {
    const obj = {};
    let meta = { type: 'object', range: [lineNumber, columnNumber, 0, 0], depth: depth };
    if (cyclicDependencies) {
      meta.parent = parentMeta;
    }
    addMetadata(meta);

    if (!isOuterMostObject) {
      i++; // skip '{'
      columnNumber++;
    }
    depth++;
    skipWhiteSpace(depth);
    while (i < s.length && (isOuterMostObject || s[i] !== '}')) {
      if (!isOuterMostObject && s[i] === ']') {
        jsonError(
          "Mismatched ']' — expected '}'",
          lineNumber,
          columnNumber,
          lineNumber,
          columnNumber + 1
        );
        break;
      }

      let keyMeta = { type: 'key', range: [lineNumber, columnNumber, 0, 0], depth: depth };
      if (cyclicDependencies) {
        keyMeta.parent = meta;
      }
      const startLineNumber = lineNumber,
        startColumnNumber = columnNumber;
      let key;
      if (s[i] === '"') {
        key = readString();
      } else {
        const bare = readBare();
        key = bare === null || bare === undefined ? '' : String(bare);
        jsonError(
          `Object key '${key}' must be a quoted string`,
          startLineNumber,
          startColumnNumber,
          lineNumber,
          columnNumber
        );
      }
      if (key !== '__proto__' && Object.prototype.hasOwnProperty.call(obj, key)) {
        jsonWarning('Duplicate key', startLineNumber, startColumnNumber);
      }
      keyMeta.range[2] = lineNumber;
      keyMeta.range[3] = columnNumber;
      keyMeta.value = key;
      addMetadata(keyMeta);

      skipWhiteSpace(depth);

      let metaSep = { type: 'objSeparator', range: [lineNumber, columnNumber, 0, 0], depth: depth };
      if (cyclicDependencies) {
        metaSep.parent = meta;
        metaSep.key = keyMeta;
      }
      addMetadata(metaSep);

      if (s[i] === ':' || s[i] === '=') {
        i++;
        columnNumber++;
      } else {
        jsonError(
          'Expected ":" or "="',
          startLineNumber,
          startColumnNumber,
          lineNumber,
          columnNumber
        );
      }

      metaSep.range[2] = lineNumber;
      metaSep.range[3] = columnNumber;

      // BeamNG's reader treats commas as whitespace everywhere, so `"key":, {...}` is valid in-game
      skipWhiteSpace(depth);

      let valueMeta = { type: 'value', range: [lineNumber, columnNumber, 0, 0], depth: depth };
      if (cyclicDependencies) {
        valueMeta.parent = meta;
        valueMeta.key = keyMeta;
      }

      let val;
      if (i >= s.length || s[i] === '}' || s[i] === ']') {
        jsonError(
          `Key "${key}" has no value`,
          startLineNumber,
          startColumnNumber,
          lineNumber,
          columnNumber
        );
        val = null;
      } else {
        val = parseValue(meta, depth + 1);
      }

      if (key !== '__proto__') {
        obj[key] = val;
      }
      valueMeta.range[2] = lineNumber;
      valueMeta.range[3] = columnNumber;
      valueMeta.value = val;
      addMetadata(valueMeta);

      skipWhiteSpace(depth);
      if (s[i] === ',') {
        i++;
        columnNumber++;
        skipWhiteSpace(depth);
      }
    }
    if (!isOuterMostObject) {
      if (s[i] === '}') {
        i++; // skip '}'
        columnNumber++;
      } else if (i >= s.length) {
        jsonError("Unclosed '{'", meta.range[0], meta.range[1], lineNumber, columnNumber);
      }
    }
    meta.range[2] = lineNumber;
    meta.range[3] = columnNumber;
    if (cyclicDependencies) {
      meta.obj = obj;
    }
    obj.__meta = meta;
    return obj;
  }

  skipWhiteSpace(0);
  const values =
    i >= s.length
      ? null
      : s[i] === '{' || s[i] === '['
        ? parseValue(null, 0)
        : parseObject(null, 0, true);
  skipWhiteSpace(0);
  if (i < s.length) {
    jsonError(
      'Unexpected content after end of document (unbalanced brackets?)',
      lineNumber,
      columnNumber,
      lineNumber,
      columnNumber + 1
    );
  }

  // create line cache
  let lineData = [];
  for (const item of metaData) {
    for (let lineIndex = item.range[0]; lineIndex <= item.range[2]; lineIndex++) {
      if (!lineData[lineIndex]) {
        lineData[lineIndex] = [];
      }
      lineData[lineIndex].push(item);
    }
  }

  if (metaData.length > 0) {
    metaData[0].origin = origin;
  }

  return {
    data: values,
    errors: errors,
    warnings: warnings,
    metaData: metaData,
    lineData: lineData,
    ...helperFunctions
  };
}

function decodeWithMetaWithDiagnostics(
  contentTextUtf8,
  filename = 'source.jbeam',
  cyclicDependencies = true
) {
  let dataBundle;
  let diagnosticsList = [];
  let errorsExist = false;
  try {
    dataBundle = decodeWithMeta(contentTextUtf8, filename, cyclicDependencies);
  } catch (e) {
    diagnosticsList.push({
      range: e.range ? e.range : [0, 0, 0, 0],
      message: `SJSON syntax exception: ${e.message}`,
      severity: 'error'
    });
    errorsExist = true;
  }

  if (dataBundle) {
    if (dataBundle.errors && dataBundle.errors.length > 0) {
      for (let e of dataBundle.errors) {
        diagnosticsList.push({
          range: e.range || [0, 0, 0, 0],
          message: `SJSON error: ${e.message}`,
          severity: 'error'
        });
        errorsExist = true;
      }
    }
    if (dataBundle.warnings && dataBundle.warnings.length > 0) {
      for (let w of dataBundle.warnings) {
        diagnosticsList.push({
          range: w.range || [0, 0, 0, 0],
          message: `SJSON warning: ${w.message}`,
          severity: 'warning'
        });
      }
    }
  }

  if (!dataBundle) {
    dataBundle = { data: null, metaData: [], lineData: [], errors: [], warnings: [] };
  }

  dataBundle.diagnosticsList = diagnosticsList;
  dataBundle.errorsExist = errorsExist;
  return dataBundle;
}

export {
  decodeWithMeta,
  decodeWithMetaWithDiagnostics,
  rangeInRange,
  cursorInRange,
  getMetaForCurBundle,
  getPreviousMeta
};

export default {
  decodeWithMeta,
  decodeWithMetaWithDiagnostics,
  rangeInRange,
  cursorInRange,
  getMetaForCurBundle,
  getPreviousMeta
};
