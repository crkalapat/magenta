import React, { useMemo } from 'react';
import katex from 'katex';

interface MathTextProps {
  text: string;
  className?: string;
  lineClassName?: string;
}

interface TextSegment {
  type: 'text' | 'math';
  value: string;
  display?: boolean;
}

/**
 * Splits a single line into plain text and LaTeX math segments ($...$ or $$...$$),
 * carefully avoiding false positives on currency like "$280" or "$40 per hour".
 */
function parseMathSegments(line: string): TextSegment[] {
  const segments: TextSegment[] = [];
  let cursor = 0;

  while (cursor < line.length) {
    const dollarIdx = line.indexOf('$', cursor);
    if (dollarIdx === -1) {
      segments.push({ type: 'text', value: line.slice(cursor) });
      break;
    }

    // Escaped dollar sign \$ -> literal $
    if (dollarIdx > 0 && line[dollarIdx - 1] === '\\') {
      const before = line.slice(cursor, dollarIdx - 1);
      if (before) segments.push({ type: 'text', value: before });
      segments.push({ type: 'text', value: '$' });
      cursor = dollarIdx + 1;
      continue;
    }

    // Display math $$...$$
    if (line[dollarIdx + 1] === '$') {
      const closeIdx = line.indexOf('$$', dollarIdx + 2);
      if (closeIdx !== -1) {
        if (dollarIdx > cursor) {
          segments.push({ type: 'text', value: line.slice(cursor, dollarIdx) });
        }
        segments.push({
          type: 'math',
          value: line.slice(dollarIdx + 2, closeIdx),
          display: true,
        });
        cursor = closeIdx + 2;
        continue;
      }
    }

    // Inline math $...$
    const nextChar = line[dollarIdx + 1];
    // Opening $ cannot be followed by whitespace
    if (nextChar && nextChar !== ' ' && nextChar !== '\t') {
      // Find closing unescaped $
      let closeIdx = dollarIdx + 1;
      while (closeIdx < line.length) {
        closeIdx = line.indexOf('$', closeIdx);
        if (closeIdx === -1) break;
        if (line[closeIdx - 1] !== '\\') break;
        closeIdx++;
      }

      if (closeIdx !== -1) {
        const inner = line.slice(dollarIdx + 1, closeIdx);
        const charBeforeClose = inner[inner.length - 1];
        const charAfterClose = line[closeIdx + 1];

        // Guard against currency pairs like "$20 and $30"
        const looksLikeCurrencyPair =
          /^\d[\d,.]*\s+/.test(inner) && Boolean(charAfterClose && /\d/.test(charAfterClose));

        if (
          inner.length > 0 &&
          charBeforeClose !== ' ' &&
          charBeforeClose !== '\t' &&
          !looksLikeCurrencyPair
        ) {
          if (dollarIdx > cursor) {
            segments.push({ type: 'text', value: line.slice(cursor, dollarIdx) });
          }
          segments.push({ type: 'math', value: inner, display: false });
          cursor = closeIdx + 1;
          continue;
        }
      }
    }

    // Otherwise treat this $ as plain text
    segments.push({ type: 'text', value: line.slice(cursor, dollarIdx + 1) });
    cursor = dollarIdx + 1;
  }

  return segments;
}

function renderLatexToHtml(latex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(latex, {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    });
  } catch {
    return latex;
  }
}

/**
 * Strips LaTeX syntax into readable speech text for Text-to-Speech.
 */
export function mathToSpeechText(text: string): string {
  return text
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '$1 over $2')
    .replace(/\\times/g, ' times ')
    .replace(/\\div/g, ' divided by ')
    .replace(/\\pm/g, ' plus or minus ')
    .replace(/\\le/g, ' less than or equal to ')
    .replace(/\\ge/g, ' greater than or equal to ')
    .replace(/\\ne/g, ' not equal to ')
    .replace(/\\cdot/g, ' times ')
    .replace(/\$/g, '')
    .replace(/\\_/g, ' blank ')
    .replace(/_{2,}/g, ' blank ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const MathText: React.FC<MathTextProps> = ({
  text,
  className = '',
  lineClassName = '',
}) => {
  const lines = useMemo(() => text.split('\n'), [text]);

  return (
    <span className={className}>
      {lines.map((line, lineIdx) => {
        const segments = parseMathSegments(line);
        const content = segments.map((seg, segIdx) => {
          if (seg.type === 'text') {
            return <React.Fragment key={segIdx}>{seg.value}</React.Fragment>;
          }
          return (
            <span
              key={segIdx}
              className="inline-block align-middle mx-[0.08em]"
              dangerouslySetInnerHTML={{
                __html: renderLatexToHtml(seg.value, Boolean(seg.display)),
              }}
            />
          );
        });

        if (lines.length === 1) {
          return <React.Fragment key={lineIdx}>{content}</React.Fragment>;
        }

        return (
          <span
            key={lineIdx}
            className={`block ${lineIdx > 0 ? 'mt-[0.38em]' : ''} ${lineClassName}`}
          >
            {content}
          </span>
        );
      })}
    </span>
  );
};
