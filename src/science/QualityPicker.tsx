import { useState } from 'react';
import { QUALITY_LABELS, qualityChoice, setQualityChoice, suggestedQuality, type QualityChoice } from './quality';

/** The display-quality choice shown on the ChemLab and PhysicsLab home pages. */
export function QualityPicker() {
  const [choice, setChoice] = useState<QualityChoice>(qualityChoice);
  const suggested = suggestedQuality();
  return <div className="sci-quality">
    <label htmlFor="sci-quality-select">3D display on this device</label>
    <select id="sci-quality-select" value={choice} onChange={(e) => { const v = e.target.value as QualityChoice; setQualityChoice(v); setChoice(v); }}>
      <option value="auto">Automatic: {QUALITY_LABELS[suggested]}</option>
      {(['low', 'balanced', 'high', 'simple'] as const).map((q) => <option key={q} value={q}>{QUALITY_LABELS[q]}</option>)}
    </select>
    <p className="tiny">{choice === 'simple' ? 'The laboratory opens without the 3D view. Every action, reading and report works the same.' : 'If the 3D view is slow or your phone gets warm, choose Low, or Simplified to work without 3D.'}</p>
  </div>;
}

