// Shows a friendly message instead of a blank page if a screen crashes.
import { Component } from 'react'

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }
  static getDerivedStateFromError(error) {
    return { error }
  }
  componentDidCatch(error, info) {
    console.error('Screen crashed:', error, info?.componentStack)
  }
  componentDidUpdate(prev) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null })
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div role="alert" className="mx-auto mt-10 max-w-md rounded-3xl bg-white p-6 text-center ring-1 ring-slate-200">
        <p className="font-serif text-2xl text-brand-900">This page hit a problem</p>
        <p className="mt-2 text-sm text-slate-600">Your saved places and trips are safe. Reload the page, or go back to Discover.</p>
        <div className="mt-4 flex justify-center gap-2">
          <button type="button" onClick={() => window.location.reload()} className="min-h-12 rounded-xl bg-brand-800 px-5 text-sm font-bold text-gold-100">Reload</button>
          <button type="button" onClick={() => { window.location.hash = '#discover'; this.setState({ error: null }) }} className="min-h-12 rounded-xl px-4 text-sm font-semibold text-brand-800 ring-1 ring-gold-300">Go to Discover</button>
        </div>
      </div>
    )
  }
}
