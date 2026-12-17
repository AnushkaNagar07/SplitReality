import { lazy, Suspense } from 'react';
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from '@/context/AuthContext';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Navbar } from '@/components/Navbar';

const LandingPage = lazy(() =>
  import('@/pages/LandingPage').then((m) => ({ default: m.LandingPage }))
);
const ExplorePage = lazy(() =>
  import('@/pages/ExplorePage').then((m) => ({ default: m.ExplorePage }))
);
const RealityDiscoveryPage = lazy(() =>
  import('@/pages/RealityDiscoveryPage').then((m) => ({ default: m.RealityDiscoveryPage }))
);
const StorySpacePage = lazy(() =>
  import('@/pages/StorySpacePage').then((m) => ({ default: m.StorySpacePage }))
);
const MyRealitiesPage = lazy(() =>
  import('@/pages/MyRealitiesPage').then((m) => ({ default: m.MyRealitiesPage }))
);
const AboutPage = lazy(() =>
  import('@/pages/AboutPage').then((m) => ({ default: m.AboutPage }))
);
const ProfilePage = lazy(() =>
  import('@/pages/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);

function RouteFallback() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center p-8">
      <div
        role="status"
        className="pastel-glass rounded-full px-6 py-3 text-sm font-medium text-[var(--plum-800)]"
      >
        Opening timeline…
      </div>
    </div>
  );
}

function AppFooter() {
  const { pathname } = useLocation();
  if (pathname.startsWith('/explore/session/') || pathname.startsWith('/story/')) {
    return null;
  }

  return (
    <footer className="relative z-10 border-t border-[var(--border-subtle)] bg-[rgba(255,250,247,0.72)] backdrop-blur-sm">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-7 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[var(--mauve-600)]">
        <div className="flex items-center gap-3">
          <img
            src="/assets/splitreality-logo.jpg"
            alt="SplitReality"
            className="w-8 h-8 rounded-lg object-cover bg-white border border-[var(--mauve-200)]"
          />
          <span>
            <strong className="text-[var(--plum-900)] font-semibold">SplitReality</strong> — one moment infinite realities
          </span>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap items-center gap-4">
          <Link to="/explore" className="hover:text-[var(--plum-950)] no-underline text-inherit">
            Explore
          </Link>
          <Link to="/realities" className="hover:text-[var(--plum-950)] no-underline text-inherit">
            My Realities
          </Link>
          <Link to="/about" className="hover:text-[var(--plum-950)] no-underline text-inherit">
            About
          </Link>
          <Link to="/profile" className="hover:text-[var(--plum-950)] no-underline text-inherit">
            Profile
          </Link>
        </nav>
      </div>
    </footer>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <div className="min-h-screen flex flex-col">
            <Navbar />
            <main id="main-content" className="flex-1" tabIndex={-1}>
              <Suspense fallback={<RouteFallback />}>
                <Routes>
                  <Route path="/" element={<LandingPage />} />
                  <Route path="/explore" element={<ExplorePage />} />
                  <Route path="/explore/session/:sessionId" element={<RealityDiscoveryPage />} />
                  <Route path="/story/:conversationId" element={<StorySpacePage />} />
                  <Route path="/realities" element={<MyRealitiesPage />} />
                  <Route path="/about" element={<AboutPage />} />
                  <Route path="/profile" element={<ProfilePage />} />
                  <Route
                    path="*"
                    element={
                      <section className="max-w-xl mx-auto px-4 py-24 text-center space-y-5">
                        <h1 className="text-4xl font-semibold">Uncharted timeline</h1>
                        <p className="text-sm text-[var(--plum-700)]">
                          This doorway does not lead to an active reality.
                        </p>
                        <Link to="/" className="btn-plum">
                          Return Home
                        </Link>
                      </section>
                    }
                  />
                </Routes>
              </Suspense>
            </main>

            <AppFooter />
          </div>
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;
