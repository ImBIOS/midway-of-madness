import { useEffect, useState } from 'react';

interface Props {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  ariaLabel: string;
  className?: string;
  onChange: (next: number) => void;
}

export function NumericInput({
  value,
  min = 0,
  max = Number.MAX_SAFE_INTEGER,
  step = 1,
  ariaLabel,
  className = '',
  onChange,
}: Props) {
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const commit = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed === '') {
      setDraft(String(min));
      onChange(min);
      return;
    }
    const parsed = Number(trimmed);
    const clamped = Number.isFinite(parsed) ? Math.min(max, Math.max(min, Math.round(parsed))) : min;
    setDraft(String(clamped));
    onChange(clamped);
  };

  const currentForAria = draft === '' ? undefined : Number(draft);

  return (
    <input
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      role="spinbutton"
      aria-label={ariaLabel}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Number.isFinite(currentForAria) ? currentForAria : min}
      value={draft}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        commit(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          const base = draft === '' ? min : value;
          const next = Math.min(max, base + step);
          setDraft(String(next));
          onChange(next);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          const base = draft === '' ? min : value;
          const next = Math.max(min, base - step);
          setDraft(String(next));
          onChange(next);
        } else if (e.key === 'Enter') {
          commit(draft);
        }
      }}
      onChange={(e) => {
        const digitsOnly = e.target.value.replace(/[^0-9]/g, '');
        if (digitsOnly === '') {
          setDraft('');
          return;
        }
        const normalized = digitsOnly.replace(/^0+(?=\d)/, '');
        const parsed = Math.min(max, Number(normalized));
        setDraft(String(parsed));
        if (parsed >= min) {
          onChange(parsed);
        }
      }}
      className={className}
    />
  );
}
