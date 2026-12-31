// The whole notebook of a finished attempt, folded away under its report, with the PDF and print buttons.
import { useMemo } from 'react';
import type { SavedAttempt } from '../chemlab/learning/store';
import type { PAttempt } from '../physicslab/learning/store';
import { ExportButtons, NotebookBody } from './NotebookView';
import { chemDoc, physicsDoc } from './notebookDoc';

export default function FullNotebook({ attempt }: { attempt: PAttempt<unknown> | SavedAttempt }) {
  const doc = useMemo(() => ('calcs' in attempt ? chemDoc(attempt) : physicsDoc(attempt)), [attempt]); if (!doc) return null;
  return <section className="nb-wrap" aria-label="Laboratory notebook"><h2>Your laboratory notebook</h2><ExportButtons doc={doc} /><details><summary>Read the full notebook</summary><NotebookBody doc={doc} /></details></section>;
}
