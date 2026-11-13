import React from 'react';
import { ArrowRight, BookOpen, CalendarCheck, GraduationCap, MapPin, Moon, Sun } from 'lucide-react';
import { useERP } from '../context/ERPContext.tsx';
import { SchoolLogo } from './ui/SchoolLogo.tsx';

const portalServices = [
  { label: 'Classes and attendance', icon: CalendarCheck },
  { label: 'Assignments and exams', icon: BookOpen },
  { label: 'Marks and results', icon: GraduationCap },
];

export function SchoolHomepage({ onPortalLogin }: { onPortalLogin: () => void }) {
  const { darkMode, toggleDarkMode } = useERP();

  return (
    <div className="school-site">
      <header className="school-header">
        <a href="/" className="school-brand">
          <SchoolLogo size="sm" />
          <span>Hussain High School<small>Ali Pur Chatha, Gujranwala</small></span>
        </a>
        <div className="school-header-actions">
          <a href="#contact" className="school-contact-link">Contact</a>
          <button type="button" className="portal-theme" onClick={toggleDarkMode}
            aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}>
            {darkMode ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button type="button" className="school-button" onClick={onPortalLogin}>
            School portal <ArrowRight size={16} />
          </button>
        </div>
      </header>
      <main className="school-main">
        <section className="school-hero" aria-labelledby="school-title">
          <div className="school-hero-copy">
            <p className="portal-eyebrow">Ali Pur Chatha, Gujranwala</p>
            <h1 id="school-title">Hussain<br />High School</h1>
            <p>We fulfill the dreams of Iqbal.</p>
            <button type="button" className="school-button" onClick={onPortalLogin}>
              Open the school portal <ArrowRight size={18} />
            </button>
          </div>
          <div className="school-crest">
            <SchoolLogo size="lg" />
            <span>Established 1996</span>
          </div>
        </section>
        <section className="school-services" aria-label="School portal services">
          {portalServices.map(({ label, icon: Icon }) => (
            <div key={label}><Icon size={21} aria-hidden="true" /><span>{label}</span></div>
          ))}
        </section>
        <section id="contact" className="school-location">
          <div>
            <h2>Visit the school</h2>
            <p>Contact the school office for admissions information.</p>
          </div>
          <div><MapPin size={21} aria-hidden="true" /> Ali Pur Chatha, Gujranwala, Punjab, Pakistan</div>
        </section>
      </main>
      <footer className="school-footer">© {new Date().getFullYear()} Hussain High School</footer>
    </div>
  );
}
