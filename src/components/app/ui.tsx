import { Toaster } from '~/components/ui/sonner';
import { useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';

/** Form pieces for the planner. Text saves when you leave the field, so 1 edit is 1 change. */

export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string; children: (id: string, described?: string) => ReactNode }) {
  const id = useId();
  const more = hint || error ? `${id}-more` : undefined;
  return (
    <div className='field'>
      <label htmlFor={id}>{label}</label>
      {children(id, more)}
      {(hint || error) && <p id={more} className={error ? 'error' : 'hint'}>{error || hint}</p>}
    </div>
  );
}

type TextProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  label: string; value: string; onSave: (value: string) => boolean | void; long?: boolean; hint?: ReactNode;
  /** Returns a sentence when the text cannot be saved. */
  check?: (value: string) => string | null;
};

export function TextField({ label, value, onSave, long, hint, check, ...rest }: TextProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState('');
  const save = () => {
    if (draft === null) return;
    const next = draft.trim();
    if (next === value.trim()) return setDraft(null);
    const wrong = check?.(next);
    if (wrong) return setError(wrong);
    onSave(next);
    setDraft(null);
  };
  const props = {
    className: 'input', value: draft ?? value, 'aria-invalid': Boolean(error) || undefined, onBlur: save,
    onChange: (e: { target: { value: string } }) => {
      setDraft(e.target.value);
      setError('');
    }
  };
  return (
    <Field label={label} hint={hint} error={error}>
      {(id, more) => long ? <textarea id={id} aria-describedby={more} rows={3} maxLength={rest.maxLength ?? 2000} disabled={rest.disabled} {...props} />
        : <input id={id} aria-describedby={more} maxLength={160} {...rest} {...props} onKeyDown={(e) => {
          if (e.key === 'Enter') save();
          if (e.key === 'Escape' && draft !== null) {
            e.stopPropagation();
            setDraft(null);
            setError('');
          }
        }} />}
    </Field>
  );
}

const two = (n: number) => String(n).padStart(2, '0');
export const toInput = (min: number | null) => (min === null ? '' : `${two(Math.floor((min % 1440) / 60))}:${two(min % 60)}`);
export const fromInput = (value: string) => (/^\d{2}:\d{2}/.test(value) ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5)) : null);

/** A clock time in minutes after midnight. `late` adds a box for times after midnight. */
export function TimeField({ label, value, onSave, late, hint, disabled, need }: { label: string; value: number | null; onSave: (v: number | null) => void; late?: boolean; hint?: string; disabled?: boolean; need?: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  const past = value !== null && value >= 1440;
  return (
    <div className='time-field'>
      <Field label={label} hint={hint}>
        {(id, more) => (
          <input
            id={id} type='time' className='input' aria-describedby={more} disabled={disabled} value={draft ?? toInput(value)}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => {
              if (draft === null) return;
              const next = fromInput(draft);
              setDraft(null);
              if (next === null && need) return;
              const full = next === null ? null : next + (past ? 1440 : 0);
              if (full !== value) onSave(full);
            }}
          />
        )}
      </Field>
      {late && value !== null && <Check label='After midnight' checked={past} onChange={(on) => onSave((value % 1440) + (on ? 1440 : 0))} />}
    </div>
  );
}

export function MinutesField({ label, value, onSave, hint, empty, max = 1440 }: { label: string; value: number | null; onSave: (v: number | null) => void; hint?: string; empty?: string; max?: number }) {
  return (
    <TextField
      label={label} value={value === null ? '' : String(value)} hint={hint} inputMode='numeric' placeholder={empty}
      check={(v) => (v === '' && empty !== undefined) || (/^\d{1,4}$/.test(v) && Number(v) <= max) ? null : `Type minutes, up to ${max}.`}
      onSave={(v) => onSave(v === '' ? null : Number(v))}
    />
  );
}

export function Pick<T extends string>({ label, value, options, onSave, hint, disabled }: { label: string; value: T; options: readonly (readonly [T, string])[]; onSave: (v: T) => void; hint?: string; disabled?: boolean }) {
  return (
    <Field label={label} hint={hint}>
      {(id, more) => (
        <select id={id} className='input' aria-describedby={more} value={value} disabled={disabled} onChange={(e) => onSave(e.target.value as T)}>
          {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
        </select>
      )}
    </Field>
  );
}

export function Check({ label, checked, onChange, name, disabled }: { label: ReactNode; checked?: boolean; onChange?: (on: boolean) => void; name?: string; disabled?: boolean }) {
  return (
    <label className='check'>
      <input type='checkbox' name={name} disabled={disabled} {...(onChange ? { checked: Boolean(checked), onChange: (e) => onChange(e.target.checked) } : { defaultChecked: checked })} />
      <span>{label}</span>
    </label>
  );
}

/** A native dialog: focus stays inside, Escape closes it. */
export function Dialog({ title, onClose, children, side }: { title: string; onClose: () => void; children: ReactNode; side?: boolean }) {
  const box = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = box.current!;
    if (!d.open) d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog ref={box} className={side ? 'dialog dialog-side' : 'dialog'} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => e.target === box.current && onClose()}>
      <div className='dialog-body'>
        <header><h2 id={id}>{title}</h2><button type='button' className='text-btn' onClick={onClose}>Close</button></header>
        {children}
      </div>
      {/* An open dialog covers the page's own notices, so it shows them itself. */}
      <Toaster />
    </dialog>
  );
}

/** Asks once more before something is gone. */
export function Sure({ label, question, yes, onYes }: { label: string; question: string; yes: string; onYes: () => void }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button type='button' className='text-btn' onClick={() => setOpen(true)}>{label}</button>;
  return (
    <span className='sure' role='group' aria-label={question}>
      <span>{question}</span>
      <button type='button' className='btn btn-go' autoFocus onClick={() => { setOpen(false); onYes(); }}>{yes}</button>
      <button type='button' className='btn' onClick={() => setOpen(false)}>Keep it</button>
    </span>
  );
}
