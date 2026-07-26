import React, { Suspense } from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { Projects } from './pages/Projects';
import { ProjectDetail } from './pages/ProjectDetail';
import { RunDetail } from './pages/RunDetail';

// The static workspace demo keeps its own global CSS — load it lazily so it
// only applies when /demo is visited.
const Home = React.lazy(() => import('./pages/Home').then((m) => ({ default: m.Home })));

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <nav className="border-b border-border bg-card">
        <div className="container mx-auto max-w-3xl flex items-center gap-6 px-4 h-12">
          <Link to="/" className="font-semibold">
            Project Babel
          </Link>
          <Link to="/" className="text-sm text-muted-foreground hover:text-foreground">
            Projects
          </Link>
          <Link to="/demo" className="text-sm text-muted-foreground hover:text-foreground">
            Demo
          </Link>
        </div>
      </nav>
      <Routes>
        <Route path="/" element={<Projects />} />
        <Route path="/project/:id" element={<ProjectDetail />} />
        <Route path="/run/:id" element={<RunDetail />} />
        <Route
          path="/demo"
          element={
            <Suspense fallback={<p className="p-8 text-muted-foreground">Loading demo…</p>}>
              <Home />
            </Suspense>
          }
        />
      </Routes>
    </BrowserRouter>
  );
};
