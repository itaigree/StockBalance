import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react';
import { parseNumber } from '../lib/format';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'prefix'> & {
  value: number | null;
  /** Called with the parsed number, or null when the field is empty/invalid. */
  onChange: (value: number | null) => void;
  /** Text shown before the input, e.g. "₪" or "$". */
  prefix?: string;
  /** Text shown after the input, e.g. "%". */
  suffix?: string;
  /** Decimals always shown when the field isn't being edited, e.g. 2 for a price ("72.90"). */
  decimals?: number;
  /**
   * Told whether the text can be read as a number (empty counts as readable), and the text, so a form
   * can refuse to save "5.5." or "100%" instead of treating it like an empty field. A field that goes
   * away doesn't report anything: the form knows whether its value still counts.
   */
  onValidityChange?: (valid: boolean, text: string) => void;
  /** An amount of money: whole, or with both decimals ("6,303.50", not "6,303.5"). */
  money?: boolean;
  /** Text to show at first instead of the value, e.g. unreadable text the form kept while the field was hidden. */
  initialText?: string;
  /** What is in it (or that it is empty) has to be corrected: marked like text that can't be read. */
  wrong?: boolean;
};

/** Shown under a field whose text can't be read as a number. */
export const UNREADABLE = 'Not a number: use digits and a dot for decimals (e.g. 2.5).';

const format = (n: number, decimals = 0) =>
  n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: Math.max(10, decimals) });

/**
 * Text input for numbers that lets the user type freely ("1,000", "0.", "") and reports the parsed
 * value. External value changes are reflected unless they match what is already typed. While the
 * user has just emptied the field, a default the parent puts in its place (e.g. the latest rate)
 * waits until the field is left, so it isn't mixed into what is being typed. The number is shown
 * with thousands separators when the field isn't being edited.
 */
export function NumberField({
  value,
  onChange,
  prefix,
  suffix,
  decimals: always = 0,
  money = false,
  className,
  onBlur,
  onFocus,
  onValidityChange,
  initialText,
  wrong = false,
  ...rest
}: Props) {
  const show = (n: number) => format(n, money && n % 1 !== 0 ? 2 : always);
  const [text, setText] = useState(() => initialText ?? (value === null ? '' : show(value)));
  const lastEmitted = useRef<number | null>(value);
  const focused = useRef(false);

  useEffect(() => {
    if (value === lastEmitted.current) return;
    if (focused.current && lastEmitted.current === null && value !== null) return;
    setText(value === null ? '' : show(value));
    lastEmitted.current = value;
  }, [value]);

  const parsed = parseNumber(text);
  const invalid = text.trim() !== '' && parsed === null;
  const onValidityRef = useRef(onValidityChange);
  onValidityRef.current = onValidityChange;
  useEffect(() => {
    onValidityRef.current?.(!invalid, text);
  }, [invalid, text]);

  return (
    <span className={`number-field${invalid || wrong ? ' invalid' : ''}${className ? ` ${className}` : ''}`}>
      {prefix && <span className="affix">{prefix}</span>}
      <input
        {...rest}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={text}
        aria-invalid={invalid || wrong || undefined}
        onChange={(e) => {
          setText(e.target.value);
          const n = parseNumber(e.target.value);
          lastEmitted.current = n;
          // Told together with the value, so the form never sees one without the other.
          onValidityRef.current?.(e.target.value.trim() === '' || n !== null, e.target.value);
          onChange(n);
        }}
        onFocus={(e) => {
          focused.current = true;
          onFocus?.(e);
        }}
        onBlur={(e) => {
          focused.current = false;
          const n = parseNumber(text);
          if (value !== lastEmitted.current) {
            // The value changed (or was filled in by the parent) while typing: show it now.
            setText(value === null ? '' : show(value));
            lastEmitted.current = value;
          } else if (n !== null) setText(show(n));
          onBlur?.(e);
        }}
      />
      {suffix && <span className="affix">{suffix}</span>}
    </span>
  );
}

/**
 * Which of a form's fields hold text that can't be read as a number, by a name the form gives each:
 * pass `trackReadable(name)` as the field's `onValidityChange`.
 */
export function useUnreadable() {
  const [unreadable, setUnreadable] = useState<Set<string>>(new Set());
  const trackReadable = (id: string) => (valid: boolean) =>
    setUnreadable((s) => {
      if (valid !== s.has(id)) return s;
      const next = new Set(s);
      if (valid) next.delete(id);
      else next.add(id);
      return next;
    });
  /** For when the fields are replaced by others: a field that goes away doesn't report anything. */
  const forgetUnreadable = () => setUnreadable(new Set());
  return { unreadable, trackReadable, forgetUnreadable };
}
