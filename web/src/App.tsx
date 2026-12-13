// Routes ↔ mockup artboards (docs/01-product-spec.md).
import type { ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Garage } from './screens/Garage.tsx';
import { Bike } from './screens/Bike.tsx';
import { BikeCost } from './screens/BikeCost.tsx';
import { Component } from './screens/Component.tsx';
import { LogService } from './screens/LogService.tsx';
import { Service } from './screens/Service.tsx';
import { Rides } from './screens/Rides.tsx';
import { Connect } from './screens/Connect.tsx';
import { AddComponent } from './screens/AddComponent.tsx';
import { AddBike } from './screens/AddBike.tsx';
import { PartsBin } from './screens/PartsBin.tsx';
import { Welcome } from './screens/Welcome.tsx';
import { AuthCallback } from './screens/AuthCallback.tsx';
import { TodoScreen } from './components/ui.tsx';
import { isDemo } from './data/index.ts';
import { useSignedIn } from './data/auth.ts';

/** Live mode: no session → Welcome. Demo mode never asks. */
function Private({ children }: { children: ReactNode }) {
  const signedIn = useSignedIn();
  const location = useLocation();
  if (signedIn === null) return <main className="screen" aria-busy="true" />;
  if (!signedIn) return <Navigate to="/welcome" replace state={{ from: location.pathname }} />;
  return <>{children}</>;
}

export function App() {
  const p = (el: ReactNode) => <Private>{el}</Private>;
  return (
    <>
      {isDemo && (
        <div
          role="note"
          style={{ position: 'fixed', top: 'calc(var(--safe-top) + 4px)', right: 8, zIndex: 30, fontSize: 10, fontWeight: 700, color: 'var(--on-accent)', background: 'var(--warn)', padding: '2px 6px', borderRadius: 6, pointerEvents: 'none' }}
        >
          DEMO DATA
        </div>
      )}
      <Routes>
        <Route path="/" element={p(<Garage />)} />
        <Route path="/welcome" element={<Welcome />} />
        <Route path="/auth/callback" element={<AuthCallback />} />
        <Route path="/connect" element={p(<Connect />)} />
        <Route path="/parts-bin" element={p(<PartsBin />)} />
        <Route path="/bike/new" element={p(<AddBike />)} />
        <Route path="/bike/:bikeId" element={p(<Bike />)} />
        <Route path="/bike/:bikeId/cost" element={p(<BikeCost />)} />
        <Route path="/bike/:bikeId/component/new" element={p(<AddComponent />)} />
        <Route path="/component/:componentId" element={p(<Component />)} />
        <Route path="/component/:componentId/log" element={p(<LogService />)} />
        <Route path="/service" element={p(<Service />)} />
        <Route path="/rides" element={p(<Rides />)} />
        <Route path="/insights" element={p(<TodoScreen title="Insights" mockup="Insights.dc.html" note="Insights arrive in v1.1 — cost per day and wear across all your bikes." />)} />
        <Route path="*" element={<TodoScreen title="Not found" mockup="Main.dc.html" note="This page doesn’t exist." />} />
      </Routes>
    </>
  );
}
