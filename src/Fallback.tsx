import { Component, type ReactNode } from "react";

/** Shows what went wrong instead of an empty page. */
export class Fallback extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="mx-auto grid max-w-xl gap-3 px-4 py-16">
        <h1>This page stopped working</h1>
        <p className="text-muted">Reload it. Minutes that this phone noted are saved. The browser said: {this.state.error.message}</p>
        <button className="button button--primary button--lg" onClick={() => location.reload()}>Reload</button>
      </main>
    );
  }
}
