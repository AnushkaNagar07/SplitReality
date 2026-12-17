import { useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Menu, User, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

export function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user } = useAuth();
  const location = useLocation();
  const isLanding = location.pathname === '/';
  const isEditorialPage =
    isLanding ||
    location.pathname === '/explore' ||
    location.pathname.startsWith('/story/');

  const navLinks = [
    { to: '/explore', label: 'Explore' },
    { to: '/about', label: 'About' },
    { to: '/realities', label: 'My Realities' },
  ];

  return (
    <>
      <a href="#main-content" className="skip-link visually-hidden">
        Skip to main content
      </a>

      <header
        className={`sticky top-0 z-40 transition-colors duration-300 ${
          isEditorialPage ? 'theme-editorial ' : ''
        }${
          isLanding
            ? 'bg-[rgba(250,247,242,0.76)] backdrop-blur-md border-b border-[var(--border-subtle)]'
            : 'bg-[rgba(255,250,247,0.85)] backdrop-blur-lg border-b border-[var(--border-subtle)]'
        }`}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-18 flex items-center justify-between gap-4">
          <Link
            to="/"
            className="flex items-center gap-3 group rounded-2xl py-1 pr-2 no-underline"
            onClick={() => setMobileOpen(false)}
          >
            <img
              src="/assets/splitreality-logo.jpg"
              alt="SplitReality — one moment infinite realities"
              className="h-12 w-12 rounded-xl object-cover shadow-sm border border-[var(--mauve-200)] bg-white"
            />
            <div className="hidden sm:flex flex-col leading-tight">
              <span
                className="font-display text-xl font-semibold text-[var(--plum-950)] tracking-tight"
                style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}
              >
                SplitReality
              </span>
              <span
                className="text-[11px] italic text-[var(--mauve-600)] tracking-wide"
                style={{ fontFamily: "'Manrope', system-ui, sans-serif" }}
              >
                one moment infinite realities
              </span>
            </div>
          </Link>

          <nav aria-label="Primary" className="hidden md:flex items-center gap-2">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                `px-3.5 py-2 rounded-full text-sm font-medium transition-colors no-underline ${
                  isActive
                    ? 'bg-[var(--pastel-lavender)] text-[var(--plum-950)]'
                    : 'text-[var(--plum-700)] hover:text-[var(--plum-950)] hover:bg-white/60'
                }`
              }
            >
              Home
            </NavLink>
            {navLinks.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `px-3.5 py-2 rounded-full text-sm font-medium transition-colors no-underline ${
                    isActive
                      ? 'bg-[var(--pastel-lavender)] text-[var(--plum-950)]'
                      : 'text-[var(--plum-700)] hover:text-[var(--plum-950)] hover:bg-white/60'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="hidden md:flex items-center gap-2.5">
            <Link
              to="/profile"
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-sm font-medium text-[var(--plum-700)] hover:text-[var(--plum-950)] hover:bg-white/70 border border-transparent hover:border-[var(--border-subtle)] transition-colors no-underline min-h-[44px]"
            >
              <User className="w-4 h-4" aria-hidden="true" />
              <span>{user ? user.email?.split('@')[0] || 'Profile' : 'Profile'}</span>
            </Link>
            <Link to="/explore" className="btn-plum !min-h-[42px] !py-2 !px-5 text-sm">
              Enter
            </Link>
          </div>

          <button
            type="button"
            className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-full border border-[var(--border-subtle)] bg-white/70 text-[var(--plum-900)]"
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-drawer"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMobileOpen((v) => !v)}
          >
            {mobileOpen ? <X className="w-5 h-5" aria-hidden="true" /> : <Menu className="w-5 h-5" aria-hidden="true" />}
          </button>
        </div>

        {mobileOpen && (
          <nav
            id="mobile-nav-drawer"
            aria-label="Mobile navigation"
            className="md:hidden border-t border-[var(--border-subtle)] bg-[rgba(255,250,247,0.96)] backdrop-blur-xl px-4 py-4 space-y-1.5"
          >
            {[
              { to: '/', label: 'Home' },
              ...navLinks,
              { to: '/profile', label: user ? `Profile (${user.email?.split('@')[0]})` : 'Profile & Sign In' },
            ].map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `block px-4 py-3 rounded-2xl text-base font-medium no-underline min-h-[44px] ${
                    isActive
                      ? 'bg-[var(--pastel-lavender)] text-[var(--plum-950)]'
                      : 'text-[var(--plum-800)] hover:bg-white/70'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
            <div className="pt-2">
              <Link
                to="/explore"
                onClick={() => setMobileOpen(false)}
                className="btn-plum w-full text-center"
              >
                Enter SplitReality →
              </Link>
            </div>
          </nav>
        )}
      </header>
    </>
  );
}
