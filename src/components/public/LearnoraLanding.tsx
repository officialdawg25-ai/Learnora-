import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowRight, Menu, X } from 'lucide-react'
import './learnora-landing.css'

type Role = 'parent' | 'learner' | 'educator' | 'institution'
type Props = { onSignIn: () => void; onStart: (role: Role) => void }

// Everything described on this page exists in the product today. No statistics, testimonials or
// partner claims are shown, and the photographs are illustrative (they are not Learnora users).
const HERO_PHOTO = 'https://images.unsplash.com/photo-1509062522246-3755977927d7?auto=format&fit=crop&w=1400&q=80'
const STUDY_PHOTO = 'https://images.unsplash.com/photo-1503676260728-1c00da094a0b?auto=format&fit=crop&w=1100&q=80'

const tools = [
  { name: 'Find my starting point', copy: 'Choose a topic you find hard. A short check traces it back to where it first went wrong, and shows what to learn first.' },
  { name: 'ChemLab', copy: 'A virtual chemistry lab. Measure, mix and heat, see what happens, then write up your results.' },
  { name: 'Learning Lab', copy: 'Check your maths working line by line and see how your topics connect. These tools run without AI.' },
  { name: 'Memory Forge', copy: 'Short reviews of topics you have practised, spaced out so they stay with you.' },
  { name: 'Exam practice', copy: 'Sit practice papers under timed conditions and see which topics cost you marks. Marks are estimates, not official results.' },
  { name: 'Live classes', copy: 'Join scheduled classes from your educators, from the same place you learn.' },
]

const journeys: { role: Role; title: string; copy: string; cta: string }[] = [
  { role: 'learner', title: 'I’m a learner', copy: 'Find your starting point and build from there.', cta: 'Start learning' },
  { role: 'parent', title: 'I’m a parent or guardian', copy: 'Follow the progress your child chooses to share.', cta: 'Join as a parent' },
  { role: 'educator', title: 'I’m an educator', copy: 'Apply for verification, then teach in Educator Studio.', cta: 'Apply as an educator' },
  { role: 'institution', title: 'I represent an institution', copy: 'Bring your classes, educators and families together.', cta: 'Register an institution' },
]

/** Reveals sections gently as they scroll into view. Off with reduced motion; never hides content
 *  if the observer is unavailable. */
function useReveal(root: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const el = root.current
    if (!el || typeof IntersectionObserver === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    el.classList.add('lx-reveal-ready')
    const io = new IntersectionObserver(entries => entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target) } }), { rootMargin: '0px 0px -8% 0px', threshold: 0.08 })
    el.querySelectorAll('[data-reveal]').forEach(n => io.observe(n))
    return () => io.disconnect()
  }, [root])
}

export default function LearnoraLanding({ onSignIn, onStart }: Props) {
  const [menuOpen, setMenuOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useReveal(root)
  const start = (role: Role) => { setMenuOpen(false); onStart(role) }
  const close = () => setMenuOpen(false)
  const Photo = ({ src, alt, eager }: { src: string; alt: string; eager?: boolean }) => (
    <img src={src} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" onError={e => { const fig = e.currentTarget.closest('figure'); if (fig) fig.hidden = true }} {...(eager ? { fetchPriority: 'high' as const } : {})} />
  )

  return <div className="lx" ref={root}>
    <header className="lx-nav">
      <a className="lx-brand" href="#top" aria-label="Learnora home"><img src="/brand/learnora-mark.svg" alt="" /><span>Learnora</span></a>
      <button className="public-menu-toggle lx-menu" onClick={() => setMenuOpen(v => !v)} aria-expanded={menuOpen} aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}>{menuOpen ? <X size={22} /> : <Menu size={22} />}</button>
      <nav className={menuOpen ? 'lx-links is-open' : 'lx-links'} aria-label="Main navigation">
        <a href="#learners" onClick={close}>Learners</a><a href="#parents" onClick={close}>Parents</a><a href="#educators" onClick={close}>Educators</a><a href="#start" onClick={close}>Institutions</a>
        <button className="public-signin lx-signin" onClick={() => { close(); onSignIn() }}>Sign in</button>
        <a className="lx-nav-cta" href="#start" onClick={close}>Get started</a>
      </nav>
    </header>

    <main id="top">
      {/* 1 */}
      <section className="lx-hero">
        <div className="lx-hero-copy">
          <p className="lx-kicker">LEARNORA</p>
          <h1>The Future of Learning.</h1>
          <p className="lx-lead">One place where learners build understanding, families stay close to progress, and educators teach with clarity.</p>
          <div className="lx-actions">
            <a className="lx-button dark" href="#experience">Explore Learnora <ArrowRight size={17} /></a>
            <a className="lx-button quiet" href="#how">Discover How It Works <ArrowDown size={17} /></a>
          </div>
        </div>
        <figure className="lx-hero-photo"><Photo src={HERO_PHOTO} alt="Learners working together at a classroom table" eager /><figcaption>Illustrative photograph</figcaption></figure>
      </section>

      {/* 2 */}
      <section className="lx-manifesto" id="how" data-reveal>
        <p className="lx-chapter">Why Learnora</p>
        <h2>Learning should be <em>experienced</em>, not simply memorised.</h2>
        <div className="lx-columns">
          <p>When something doesn’t make sense, the gap usually started earlier. Learnora checks a topic, traces it back to where understanding first broke down, and shows you what to learn first.</p>
          <p>Then you practise in ways that stay: checking your own working step by step, running experiments in a virtual lab, and reviewing topics just before you would forget them.</p>
        </div>
      </section>

      {/* 3 */}
      <section className="lx-story" id="learners" data-reveal>
        <div className="lx-story-copy">
          <p className="lx-chapter">For learners</p>
          <h2>Discover what you’re capable of.</h2>
          <p className="lx-body">Start where you are, not where a timetable says you should be. Every tool is built to help you understand, not just to get an answer.</p>
          <ul className="lx-list">
            <li><strong>Find your starting point.</strong> A short check that finds the earliest gap.</li>
            <li><strong>Practise and remember.</strong> Memory Forge brings topics back at the right time.</li>
            <li><strong>Prepare for exams.</strong> Timed practice papers, with estimated marks by topic.</li>
            <li><strong>Ask for help.</strong> An AI learning companion, with a daily allowance on each plan.</li>
          </ul>
          <button className="lx-button dark" onClick={() => start('learner')}>Start as a learner <ArrowRight size={17} /></button>
        </div>
        <figure className="lx-story-photo"><Photo src={STUDY_PHOTO} alt="A young person reading and studying at a desk" /><figcaption>Illustrative photograph</figcaption></figure>
      </section>

      {/* 4 */}
      <section className="lx-parents" id="parents" data-reveal>
        <div className="lx-parents-head">
          <p className="lx-chapter">For parents & guardians</p>
          <h2>Be part of their progress.</h2>
        </div>
        <div className="lx-steps">
          <article><span>1</span><h3>Your child invites you</h3><p>From their Family page, your child issues a one-time code. It expires after 72 hours and works once.</p></article>
          <article><span>2</span><h3>They choose what you see</h3><p>Your child picks the categories of information to share. You see only what they have agreed to.</p></article>
          <article><span>3</span><h3>Learnora verifies the relationship</h3><p>A connection doesn’t establish legal guardianship. Records appear only after independent verification.</p></article>
        </div>
        <button className="lx-button dark" onClick={() => start('parent')}>Join as a parent or guardian <ArrowRight size={17} /></button>
      </section>

      {/* 5 */}
      <section className="lx-educators" id="educators" data-reveal>
        <div>
          <p className="lx-chapter light">For educators</p>
          <h2>Empower the people who shape tomorrow.</h2>
          <p className="lx-body">Educator Studio brings the practical work of teaching into one place. Learnora verifies every educator before they can publish or teach, so learners and families know who they are learning from.</p>
          <button className="lx-button light" onClick={() => start('educator')}>Apply as an educator <ArrowRight size={17} /></button>
        </div>
        <ul className="lx-ledger">
          <li><strong>Build courses</strong><span>Modules, lessons and resources</span></li>
          <li><strong>Create assessments</strong><span>Questions, marking and feedback</span></li>
          <li><strong>Teach live</strong><span>Schedule classes for your learners</span></li>
          <li><strong>Understand your class</strong><span>See where learners need support</span></li>
          <li><strong>Mark practice exams</strong><span>Review answers the system couldn’t mark</span></li>
        </ul>
      </section>

      {/* 6 */}
      <section className="lx-access" data-reveal>
        <p className="lx-chapter">Access</p>
        <h2>Your location should never define your potential.</h2>
        <div className="lx-access-grid">
          <article><h3>Save courses for offline reading</h3><p>Download a course to your device and keep reading without a connection.</p></article>
          <article><h3>Progress that waits for you</h3><p>Lesson progress and practice answers made offline are kept on your device and sent when you reconnect.</p></article>
          <article><h3>ChemLab keeps working</h3><p>An experiment you have started can continue without a connection.</p></article>
          <article><h3>Data saver</h3><p>Switch live classes to audio only and turn off decorative motion. A meter estimates how much data Learnora has downloaded.</p></article>
        </div>
        <p className="lx-note">Learnora still uses mobile data when you are online; data saver helps you use less.</p>
      </section>

      {/* 7 */}
      <section className="lx-experience" id="experience" data-reveal>
        <div className="lx-section-head">
          <p className="lx-chapter">Inside Learnora</p>
          <h2>Experience the difference.</h2>
        </div>
        <ol className="lx-tools">
          {tools.map((t, i) => <li key={t.name}><span className="lx-num">{String(i + 1).padStart(2, '0')}</span><h3>{t.name}</h3><p>{t.copy}</p></li>)}
        </ol>
      </section>

      {/* 8 */}
      <section className="lx-ecosystem" data-reveal>
        <h2>One ecosystem. <em>Different journeys.</em> One shared future.</h2>
        <div className="lx-roles">
          <article><h3>Learners</h3><p>Learn, practise and decide what to share.</p></article>
          <article><h3>Families</h3><p>Follow the progress a learner shares with them.</p></article>
          <article><h3>Educators</h3><p>Teach, assess and support, once verified.</p></article>
          <article><h3>Institutions</h3><p>Organise classes, staff and communication, once approved.</p></article>
        </div>
      </section>

      {/* 9 */}
      <section className="lx-start" id="start" data-reveal>
        <p className="lx-chapter light">Begin</p>
        <h2>Your next chapter starts here.</h2>
        <div className="lx-journeys">
          {journeys.map(j => <button key={j.role} className="lx-journey" onClick={() => start(j.role)}>
            <strong>{j.title}</strong><span>{j.copy}</span><em>{j.cta} <ArrowRight size={16} /></em>
          </button>)}
        </div>
        <p className="lx-signin-line">Already have an account? <button onClick={onSignIn}>Sign in</button></p>
      </section>
    </main>

    <footer className="lx-footer">
      <a className="lx-brand" href="#top"><img src="/brand/learnora-mark.svg" alt="" /><span>Learnora</span></a>
      <nav aria-label="Footer"><a href="#learners">Learners</a><a href="#parents">Parents</a><a href="#educators">Educators</a><a href="#start">Get started</a></nav>
      <small>Photographs are illustrative and do not show Learnora users.</small>
    </footer>
  </div>
}
