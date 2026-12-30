/** Text tool: whatever is typed or formatted here shows in the preview straight away. */
import React from 'react';
import { LengthUnit } from '../types';
import { FontLibrary } from './textLayer';
import { fromMillimeters, toMillimeters, UNIT_LABELS } from '../core/units';
import { MAX_TEXT_LENGTH, TEXT_LIMITS, TextAlign, TextSettings, snapToTextLimit } from '../core/text';

type NumericSetting = 'letterHeightMm' | 'boxWidthMm' | 'lineSpacing' | 'letterSpacingMm' | 'slantDeg';

interface TextPanelProps {
  units: LengthUnit;
  library: FontLibrary;
  selectedFont: string | null;
  initial: TextSettings;
  editing: boolean;
  onSelectFont: (fileName: string) => void;
  onOpenFontFolder: () => void;
  onRefreshFonts: () => void;
  /** Returns an error message, or null when the text was drawn. */
  onChange: (settings: TextSettings) => string | null;
  /** Starts another text layer with the same formatting. */
  onNewText: (style: TextSettings) => void;
}

interface NumberFieldProps {
  label: string;
  setting: NumericSetting;
  value: number;
  units?: LengthUnit;
  suffix?: string;
  step: number;
  onChange: (value: number) => void;
}

const ALIGNMENTS: readonly { value: TextAlign; label: string }[] = [
  { value: 'left', label: 'Left' },
  { value: 'center', label: 'Center' },
  { value: 'right', label: 'Right' }
];
const DISPLAY_ROUNDING = 0.00051; // fields show 3 decimals
const LENGTH_STEP: Record<LengthUnit, number> = { mm: 0.5, cm: 0.05, in: 0.02, ft: 0.002 };

/** Keeps what the user is typing, and only passes on values that are in range. */
const NumberField: React.FC<NumberFieldProps> = ({ label, setting, value, units, suffix, step, onChange }) => {
  const show = (v: number) => (units ? fromMillimeters(v, units) : v);
  const [draft, setDraft] = React.useState(() => String(Number(show(value).toFixed(3))));
  const toValue = (shown: number) => (units ? toMillimeters(shown, units) : shown);
  const parse = (text: string) => (
    text.trim() === '' ? undefined : snapToTextLimit(setting, toValue(Number(text)), toValue(DISPLAY_ROUNDING))
  );
  const valid = parse(draft) !== undefined;
  const { min, max } = TEXT_LIMITS[setting];
  const id = `text-${setting}`;
  return (
    <span className="text-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="number"
        step={step}
        value={draft}
        aria-invalid={!valid}
        title={`${Number(show(min).toFixed(3))} to ${Number(show(max).toFixed(3))}`}
        onChange={(event) => {
          setDraft(event.target.value);
          const next = parse(event.target.value);
          if (next !== undefined) onChange(next);
        }}
      />
      <span>{units ? UNIT_LABELS[units] : suffix}</span>
    </span>
  );
};

export const TextPanel: React.FC<TextPanelProps> = ({
  units, library, selectedFont, initial, editing, onSelectFont, onOpenFontFolder, onRefreshFonts, onChange, onNewText
}) => {
  const [settings, setSettings] = React.useState(initial);
  const [problem, setProblem] = React.useState<string | null>(null);

  const fontFile = settings.fontFile || selectedFont || '';

  const change = (patch: Partial<TextSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    setProblem(onChange(next));
  };
  const toggle = (label: string, active: boolean, patch: Partial<TextSettings>) => (
    <button
      key={label}
      type="button"
      className={`toolbar-btn${active ? ' active' : ''}`}
      aria-pressed={active}
      onClick={() => change(patch)}
    >
      {label}
    </button>
  );

  return (
    <section className="text-panel" aria-label="Text tool">
      <div className="text-panel-row">
        <strong>{editing ? 'Edit text' : 'New text'}</strong>
        <label htmlFor="text-font">Font</label>
        <select
          id="text-font"
          value={fontFile}
          disabled={library.fonts.length === 0}
          aria-describedby="text-font-hint"
          onChange={(event) => {
            onSelectFont(event.target.value);
            change({ fontFile: event.target.value });
          }}
        >
          {!fontFile && <option value="">No fonts found</option>}
          {fontFile && !library.fonts.some((entry) => entry.fileName === fontFile) && (
            <option value={fontFile}>{`${fontFile} (missing)`}</option>
          )}
          {library.fonts.map(({ fileName, font }) => (
            <option key={fileName} value={fileName}>{`${font.name} (${fileName})`}</option>
          ))}
        </select>
        <button type="button" className="toolbar-btn" onClick={onOpenFontFolder}>Open fonts folder</button>
        <button type="button" className="toolbar-btn" onClick={onRefreshFonts}>Refresh</button>
      </div>
      <p id="text-font-hint" className="hint text-font-hint">
        To add a font, put its .json file in <code>{library.folder || 'the fonts folder'}</code> and click Refresh.
        {' '}Only single-line handwriting fonts work, not .ttf or .otf files.
      </p>
      {library.problems.map((text) => <p key={text} className="error-message">{text}</p>)}
      <textarea
        id="text-content"
        aria-label="Text"
        rows={5}
        maxLength={MAX_TEXT_LENGTH}
        placeholder="Type here and it shows in the preview. Spaces at the start of a line indent it."
        value={settings.content}
        onChange={(event) => change({ content: event.target.value })}
      />
      <div className="text-panel-row">
        <NumberField key={`size-${units}`} label="Letter height" setting="letterHeightMm" units={units} step={LENGTH_STEP[units]} value={settings.letterHeightMm} onChange={(letterHeightMm) => change({ letterHeightMm })} />
        <NumberField key={`width-${units}`} label="Wrap width" setting="boxWidthMm" units={units} step={LENGTH_STEP[units]} value={settings.boxWidthMm} onChange={(boxWidthMm) => change({ boxWidthMm })} />
        <NumberField label="Line spacing" setting="lineSpacing" suffix="×" step={0.05} value={settings.lineSpacing} onChange={(lineSpacing) => change({ lineSpacing })} />
        <NumberField key={`gap-${units}`} label="Letter spacing" setting="letterSpacingMm" units={units} step={LENGTH_STEP[units]} value={settings.letterSpacingMm} onChange={(letterSpacingMm) => change({ letterSpacingMm })} />
        <NumberField label="Slant" setting="slantDeg" suffix="°" step={1} value={settings.slantDeg} onChange={(slantDeg) => change({ slantDeg })} />
      </div>
      <div className="text-panel-row">
        <span className="text-align-group" role="group" aria-label="Alignment">
          {ALIGNMENTS.map(({ value, label }) => toggle(label, settings.align === value, { align: value }))}
        </span>
        {toggle('Bold', settings.bold, { bold: !settings.bold })}
        {toggle('Underline', settings.underline, { underline: !settings.underline })}
        <button
          type="button"
          className="toolbar-btn"
          title="Pick different versions of each letter"
          onClick={() => change({ seed: (settings.seed + 1) % TEXT_LIMITS.seed.max })}
        >
          Shuffle letters
        </button>
        <button
          type="button"
          className="toolbar-btn text-add-btn"
          disabled={!editing}
          title="Start another piece of text on its own layer"
          onClick={() => onNewText(settings)}
        >
          New text
        </button>
      </div>
      {problem && <p className="error-message" role="alert">{problem}</p>}
    </section>
  );
};
