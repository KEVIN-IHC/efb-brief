import { expect, it } from 'vitest';
import { parseDispatch } from './aviator';

// 지어낸 글 (형식만 같음)
const TEXT = `2. FLIGHT SPECIAL NOTICE
  - LONG NOTICE FIRST LINE
    SECOND LINE
3. MEL / CDL ITEMS
  - MEL 25-00-00A : TEST
5. DISPATCH NOTES
  - TURB/CB
    * LINE A
      UNTIL FL400
  - TANK : 0 LBS`;

it('노트 묶음·하위 줄을 OFP 그대로', () => {
  const d = parseDispatch(TEXT.split('\n').map((text, i) => ({ text, n: i + 1 })) as Parameters<typeof parseDispatch>[0]);
  expect(d.notes.map((n) => [n.sec, n.lines.map((l) => l.text)])).toEqual([
    ['FLIGHT SPECIAL NOTICE', ['LONG NOTICE FIRST LINE SECOND LINE']],
    ['DISPATCH NOTES', ['TURB/CB', 'LINE A', 'UNTIL FL400']],
    ['DISPATCH NOTES', ['TANK : 0 LBS']],
  ]);
  expect(d.notes[1].text).toBe('TURB/CB · LINE A UNTIL FL400');
  expect(d.mel).toHaveLength(1);
});
