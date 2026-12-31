// The Science Labs catalogue: every experiment in ChemLab and PhysicsLab, with its curriculum status.
// Grades and topics are shown exactly as drafted in the content files and are all awaiting review by a
// subject educator; nothing here asserts an official CAPS reference.

export interface CatalogueRow { id: string; lab: 'ChemLab' | 'PhysicsLab'; discipline: string; title: string; grade: number | null; topic: string | null; status: 'awaiting_verification' | 'not_mapped' }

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
  { id: 'PL-18', lab: 'PhysicsLab', discipline: 'Physics: electricity', title: 'Breadboard circuits: does a lamp obey Ohm’s law?', grade: null, topic: null, status: 'not_mapped' },
  { id: 'PL-19', lab: 'PhysicsLab', discipline: 'Physics: electricity', title: 'The internal resistance of a battery', grade: null, topic: null, status: 'not_mapped' },
  { id: 'PL-20', lab: 'PhysicsLab', discipline: 'Physics: electricity', title: 'The oscilloscope: period, frequency and peak voltage', grade: null, topic: null, status: 'not_mapped' },
];

export function ScienceCatalogue({ rows }: { rows: CatalogueRow[] }) {
  const sorted = [...rows].sort((a, b) => (a.grade ?? 99) - (b.grade ?? 99) || a.lab.localeCompare(b.lab) || a.id.localeCompare(b.id));
  return <section className="sci-catalogue" aria-labelledby="sci-cat-h">
    <h2 id="sci-cat-h" className="cl-subhead">Science Labs catalogue and curriculum status</h2>
    <p className="tiny">Grades and topics are draft links from Learnora's content team. None has yet been verified against the official CAPS documents by a subject educator, so treat them as a guide, not a curriculum reference.</p>
    <div className="sci-scroll" tabIndex={0} role="region" aria-label="Catalogue table (scrolls sideways)"><table className="sci-table">
      <thead><tr><th>Experiment</th><th>Lab</th><th>Discipline</th><th>Draft grade</th><th>Draft topic</th><th>Curriculum link</th></tr></thead>
      <tbody>{sorted.map((r) => <tr key={r.id}><td><b>{r.id}</b> {r.title}</td><td>{r.lab}</td><td>{r.discipline}</td><td>{r.grade ?? '–'}</td><td>{r.topic ?? '–'}</td>
        <td>{r.status === 'awaiting_verification' ? 'Awaiting verification' : 'Not yet mapped'}</td></tr>)}</tbody>
    </table></div>
  </section>;
}
