// Keeps the rest of the app usable when one screen fails to load, for
// example a screen opened offline before it was ever saved on the device.
import { Component } from 'react'
import type { ReactNode } from 'react'
import { noteProblem } from '../../lib/problemLog'

type State = { error: Error | null }
export default class ViewErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, State> {
  state: State = { error: null }
  static getDerivedStateFromError(error: Error): State { return { error } }
  componentDidCatch(error: Error) { noteProblem(error) }
  componentDidUpdate(prev: { resetKey: string }) { if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null }) }
  render() {
    if (!this.state.error) return this.props.children
    const offline = typeof navigator !== 'undefined' && !navigator.onLine
    return <main className="learner-empty" role="alert">
      <p>{offline ? 'This page is not saved on this device yet, so it cannot open offline. Open it once while connected and it will work offline next time.' : 'This page could not be loaded. Check your connection and try again.'}</p>
      <button className="secondary-button" onClick={() => this.setState({ error: null })}>Try again</button>
    </main>
  }
}
