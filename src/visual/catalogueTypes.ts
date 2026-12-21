// Shared shape for catalogue widgets (blueprint L-02 / L-03). A widget is a
// pure model (this file's WidgetMeta, unit-tested in Node) plus a small SVG
// view in src/visual/views/. The generic host in widgets/WidgetHost.tsx
// builds the controls from `params`, so every control changes the model.

export type Subject = 'mathematics' | 'physical_sciences' | 'life_sciences' | 'geography';

export type ParamDef = {
  label: string;
  min: number;
  max: number;
  step: number;
  unit?: string;
  /** How the current value is shown and read aloud. */
  format?: (v: number) => string;
};

export type Params = Record<string, number>;

export type WidgetMeta<P extends Params = Params, C = unknown> = {
  key: string;
  version: string;
  subject: Subject;
  /** Intended grades. NOT verified against CAPS until a specialist reviews the widget. */
  grades: readonly [number, number];
  title: string;
  kind: 'widget' | 'simulation';
  params: { [K in keyof P]: ParamDef };
  defaults: P;
  assumptions: readonly string[];
  /** Parameter that the Play button advances (simulations only). */
  time?: keyof P & string;
  validate?: (p: P) => string[];
  compute: (p: P) => C;
  describe: (p: P, c: C) => string;
  facts: (p: P, c: C) => Array<[string, string]>;
};

/** Defines a widget with full type checking of params against compute/describe. */
export function defineWidget<P extends Params, C>(meta: WidgetMeta<P, C>): WidgetMeta<P, C> {
  return meta;
}
