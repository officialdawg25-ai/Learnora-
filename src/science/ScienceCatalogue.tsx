// The Science Labs catalogue: every experiment in ChemLab, PhysicsLab and the Discovery practicals, with its curriculum status.
// Grades and topics are shown exactly as drafted in the content files and are all awaiting review by a
// subject educator; nothing here asserts an official CAPS reference.
import { MAP, placeOf } from './curriculum';

export interface CatalogueRow { id: string; lab: 'ChemLab' | 'PhysicsLab' | 'Discovery'; /** Who the wording suits (Learnora's own judgement). */ level?: string; discipline: string; title: string; grade: number | null; topic: string | null; status: 'awaiting_verification' | 'not_mapped' }

/** PhysicsLab entries (kept here, small, so ChemLab can list them without loading PhysicsLab). */
export const PHYSICS_ROWS: CatalogueRow[] = [
  { id: 'PL-01', lab: 'PhysicsLab', discipline: 'Physics: mechanics', title: 'The simple pendulum: finding g', grade: null, topic: null, status: 'not_mapped' },
  { id: 'PL-02', lab: 'PhysicsLab', discipline: 'Physics: mechanics', title: 'Hooke’s law: the spring constant', grade: null, topic: null, status: 'not_mapped' },
  { id: 'PL-03', lab: 'PhysicsLab', discipline: 'Physics: electricity', title: 'Ohm’s law: the resistance of a resistor', grade: null, topic: null, status: 'not_mapped' },
  { id: 'PL-04', lab: 'PhysicsLab', discipline: 'Physics: optics', title: 'Focal length of a converging lens', grade: null, topic: null, status: 'not_mapped' },
  { id: 'PL-05', lab: 'PhysicsLab', discipline: 'Physics: mechanics', title: 'Newton’s second law: force and acceleration', grade: null, topic: null, status: 'not_mapped' },
  { id: 'PL-06', lab: 'PhysicsLab', discipline: 'Physics: mechanics', title: 'Friction: the coefficient of kinetic friction', grade: null, topic: null, status: 'not_mapped' },
  { id: 'PL-07', lab: 'PhysicsLab', discipline: 'Physics: mechanics', title: 'Conservation of momentum in a collision', grade: null, topic: null, status: 'not_mapped' },
  { id: 'PL-08', lab: 'PhysicsLab', discipline: 'Physics: mechanics', title: 'Energy: potential to kinetic on a ramp', grade: null, topic: null, status: 'not_mapped' },
  { id: 'PL-09', lab: 'PhysicsLab', discipline: 'Physics: mechanics', title: 'Work and power: an electric motor lifting loads', grade: null, topic: null, status: 'not_mapped' },
  { id: 'PL-10', lab: 'PhysicsLab', discipline: 'Physics: optics', title: 'Refraction: Snell’s law and refractive index', grade: null, topic: null, status: 'not_mapped' },
  { id: 'PL-11', lab: 'PhysicsLab', discipline: 'Physics: electricity', title: 'Resistors in series and in parallel', grade: null, topic: null, status: 'not_mapped' },
  { id: 'PL-12', lab: 'PhysicsLab', discipline: 'Physics: mechanics', title: 'Projectile motion: range, height and time', grade: null, topic: null, status: 'not_mapped' },
  { id: 'PL-13', lab: 'PhysicsLab', discipline: 'Physics: mechanics', title: 'Vertical projectile motion: up, stop and down', grade: null, topic: null, status: 'not_mapped' },
  { id: 'PL-14', lab: 'PhysicsLab', discipline: 'Physics: mechanics', title: 'Newton’s first law: moving with no net force', grade: null, topic: null, status: 'not_mapped' },
  { id: 'PL-15', lab: 'PhysicsLab', discipline: 'Physics: mechanics', title: 'Newton’s third law: forces in pairs', grade: null, topic: null, status: 'not_mapped' },
  { id: 'PL-16', lab: 'PhysicsLab', discipline: 'Physics: mechanics', title: 'Collisions: elastic and inelastic', grade: null, topic: null, status: 'not_mapped' },
  { id: 'PL-17', lab: 'PhysicsLab', discipline: 'Physics: waves and sound', title: 'The Doppler effect: a passing siren', grade: null, topic: null, status: 'not_mapped' },
  { id: 'PL-18', lab: 'PhysicsLab', discipline: 'Physics: electricity', title: 'Breadboard circuits: a lamp and a resistor compared', grade: null, topic: null, status: 'not_mapped' },
  { id: 'PL-19', lab: 'PhysicsLab', discipline: 'Physics: electricity', title: 'The internal resistance of a battery', grade: null, topic: null, status: 'not_mapped' },
  { id: 'PL-20', lab: 'PhysicsLab', discipline: 'Physics: electricity', title: 'The oscilloscope: period, frequency and peak voltage', grade: null, topic: null, status: 'not_mapped' },
  { id: 'CH-01', lab: 'Discovery', discipline: 'Chemistry', title: 'Rate and concentration: the vanishing cross', grade: null, level: 'Grades 10–12', topic: null, status: 'not_mapped' },
  { id: 'CH-02', lab: 'Discovery', discipline: 'Chemistry', title: 'Rate and temperature: activation energy', grade: null, level: 'Grades 10–12', topic: null, status: 'not_mapped' },
  { id: 'CH-03', lab: 'Discovery', discipline: 'Chemistry', title: 'The limiting reagent: magnesium and acid', grade: null, level: 'Grades 10–12', topic: null, status: 'not_mapped' },
  { id: 'CH-04', lab: 'Discovery', discipline: 'Chemistry', title: 'Gas pressure and temperature: finding absolute zero', grade: null, level: 'Grades 10–12', topic: null, status: 'not_mapped' },
  { id: 'CH-05', lab: 'Discovery', discipline: 'Chemistry', title: 'Gas volume and temperature: Charles’s law', grade: null, level: 'Grades 10–12', topic: null, status: 'not_mapped' },
  { id: 'CH-06', lab: 'Discovery', discipline: 'Chemistry', title: 'Distillation: separating ethanol and water', grade: null, level: 'Grades 10–12', topic: null, status: 'not_mapped' },
  { id: 'CH-07', lab: 'Discovery', discipline: 'Chemistry', title: 'Paper chromatography: which dye is it?', grade: null, level: 'Grades 7–12', topic: null, status: 'not_mapped' },
  { id: 'CH-08', lab: 'Discovery', discipline: 'Chemistry', title: 'pH curves: strong and weak acids', grade: null, level: 'Grades 10–12', topic: null, status: 'not_mapped' },
  { id: 'CH-09', lab: 'Discovery', discipline: 'Chemistry', title: 'Strength and concentration are not the same', grade: null, level: 'Grades 10–12', topic: null, status: 'not_mapped' },
  { id: 'CH-10', lab: 'Discovery', discipline: 'Chemistry', title: 'Organic molecules: structure and boiling point', grade: null, level: 'Grades 10–12', topic: null, status: 'not_mapped' },
  { id: 'EN-01', lab: 'Discovery', discipline: 'Environmental and applied', title: 'Water quality along a river', grade: null, level: 'Grades 7–12', topic: null, status: 'not_mapped' },
  { id: 'EN-02', lab: 'Discovery', discipline: 'Environmental and applied', title: 'A solar panel: angle, load and power', grade: null, level: 'Grades 10–12', topic: null, status: 'not_mapped' },
  { id: 'EN-03', lab: 'Discovery', discipline: 'Environmental and applied', title: 'Soil: which one holds the most water?', grade: null, level: 'Grades 6–10', topic: null, status: 'not_mapped' },
  { id: 'EN-04', lab: 'Discovery', discipline: 'Environmental and applied', title: 'Bridges: how thickness changes stiffness', grade: null, level: 'Grades 9–12', topic: null, status: 'not_mapped' },
  { id: 'EN-05', lab: 'Discovery', discipline: 'Environmental and applied', title: 'The electric motor: speed, load and efficiency', grade: null, level: 'Grades 10–12', topic: null, status: 'not_mapped' },
  { id: 'JR-01', lab: 'Discovery', discipline: 'Physics: electricity', title: 'Magnets: does card stop the pull?', grade: null, level: 'Grades 4–6', topic: null, status: 'not_mapped' },
  { id: 'JR-02', lab: 'Discovery', discipline: 'Chemistry', title: 'Ice, water, steam: heating ice', grade: null, level: 'Grades 4–6', topic: null, status: 'not_mapped' },
  { id: 'JR-03', lab: 'Discovery', discipline: 'Physics: waves and light', title: 'Light and shadows: how big is the shadow?', grade: null, level: 'Grades 4–6', topic: null, status: 'not_mapped' },
  { id: 'JR-04', lab: 'Discovery', discipline: 'Physics: electricity', title: 'Simple circuits: how bright are the lamps?', grade: null, level: 'Grades 4–6', topic: null, status: 'not_mapped' },
  { id: 'JR-05', lab: 'Discovery', discipline: 'Environmental and applied', title: 'Growing beans: how much water is best?', grade: null, level: 'Grades 4–6', topic: null, status: 'not_mapped' },
  { id: 'JR-06', lab: 'Discovery', discipline: 'Environmental and applied', title: 'Where does the puddle go? Evaporation', grade: null, level: 'Grades 4–6', topic: null, status: 'not_mapped' },
  { id: 'JR-07', lab: 'Discovery', discipline: 'Physics: mechanics', title: 'Mass and weight: Earth, Moon and Mars', grade: null, level: 'Grades 7–9', topic: null, status: 'not_mapped' },
  { id: 'JR-08', lab: 'Discovery', discipline: 'Environmental and applied', title: 'Keeping warm: insulation and energy', grade: null, level: 'Grades 7–9', topic: null, status: 'not_mapped' },
  { id: 'JR-09', lab: 'Discovery', discipline: 'Environmental and applied', title: 'Cells under the microscope: how long is a cell?', grade: null, level: 'Grades 7–9', topic: null, status: 'not_mapped' },
  { id: 'JR-10', lab: 'Discovery', discipline: 'Chemistry', title: 'Hot or cold? Energy in chemical reactions', grade: null, level: 'Grades 7–9', topic: null, status: 'not_mapped' },
  { id: 'JR-11', lab: 'Discovery', discipline: 'Physics: electricity', title: 'Make an electromagnet stronger', grade: null, level: 'Grades 7–9', topic: null, status: 'not_mapped' },
  { id: 'JR-12', lab: 'Discovery', discipline: 'Physics: mechanics', title: 'Plan your own test: the best parachute', grade: null, level: 'Grades 7–9', topic: null, status: 'not_mapped' },
];

export function ScienceCatalogue({ rows }: { rows: CatalogueRow[] }) {
  const sorted = [...rows].sort((a, b) => (a.grade ?? 99) - (b.grade ?? 99) || a.lab.localeCompare(b.lab) || a.id.localeCompare(b.id));
  return <section className="sci-catalogue" aria-labelledby="sci-cat-h">
    <h2 id="sci-cat-h" className="cl-subhead">Science Labs catalogue and curriculum status</h2>
    <p className="tiny">Grades and topics are draft links from Learnora's content team. None has yet been verified against the official CAPS documents by a subject educator, so treat them as a guide, not a curriculum reference. Suggested areas come from map {MAP.version} ({MAP.made}, {MAP.status === 'reviewed' ? `reviewed by ${MAP.reviewedBy}, ${MAP.reviewedOn}` : 'draft, not reviewed'}), which is kept apart from the practicals so that it can be updated on its own.</p>
    <div className="sci-scroll" tabIndex={0} role="region" aria-label="Catalogue table (scrolls sideways)"><table className="sci-table">
      <thead><tr><th>Experiment</th><th>Lab</th><th>Discipline</th><th>Draft grade</th><th>Draft topic or area</th><th>Curriculum link</th></tr></thead>
      <tbody>{sorted.map((r) => <tr key={r.id}><td><b>{r.id}</b> {r.title}</td><td>{r.lab}</td><td>{r.discipline}</td><td>{r.grade ?? r.level?.replace('Grades ', '') ?? '–'}</td><td>{r.topic ?? placeOf(r.id) ?? 'Extension'}</td>
        <td>{r.status === 'awaiting_verification' ? 'Awaiting verification' : placeOf(r.id) ? 'Draft area, awaiting verification' : 'Not mapped'}</td></tr>)}</tbody>
    </table></div>
  </section>;
}
