import { Component, StrictMode } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App.tsx';
import { configProblem } from './lib/supabase.ts';
import './styles/tokens.css';
import './styles/ui.css';

/** Last line of defence: a crash shows what happened instead of a blank screen. */
class Crash extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return <Problem title="Gearlog hit an error" detail={this.state.error.message} />;
  }
}

function Problem({ title, detail }: { title: string; detail: string }) {
  return (
    <main className="screen" style={{ justifyContent: 'center', textAlign: 'center' }}>
      <h1 className="h2">{title}</h1>
      <p className="muted" style={{ margin: 0 }} role="alert">{detail}</p>
      <button type="button" className="btn-secondary" style={{ alignSelf: 'center' }} onClick={() => location.reload()}>Reload</button>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {configProblem ? (
      <Problem title="This build isn’t configured" detail={`${configProblem} Set it under Cloudflare → Settings → Build → Variables, then rebuild.`} />
    ) : (
      <Crash>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </Crash>
    )}
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('/sw.js');
}
