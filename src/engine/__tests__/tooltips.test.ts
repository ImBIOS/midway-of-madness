import { expect, it } from 'vitest';
import { cleanTooltipCopy } from '../../utils/formatters';

it('keeps sentence boundaries when Valve uses consecutive line breaks', () => {
  expect(cleanTooltipCopy('Astral Step can be learned at level 1. ·  · Whenever Void Spirit teleports')).toBe(
    'Astral Step can be learned at level 1. Whenever Void Spirit teleports'
  );
  expect(cleanTooltipCopy('Damage · · · · Radius')).toBe('Damage · Radius');
  expect(cleanTooltipCopy('First! · · · Next? · · Last.')).toBe('First! Next? Last.');
});
