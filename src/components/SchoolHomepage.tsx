import React from 'react';
import { ArrowRight, BookOpen, CalendarDays, MapPin, Moon, School, Sun } from 'lucide-react';
import { useERP } from '../context/ERPContext.tsx';
import { SchoolLogo } from './ui/SchoolLogo.tsx';

interface SchoolHomepageProps {
  onPortalLogin: () => void;
}

const schoolName = 'Hussain High School Ali Pur Chatha, Gujranwala';
const schoolLocation = 'Ali Pur Chatha, Gujranwala, Punjab, Pakistan';

const navigation = [
  { label: 'Home', href: '#home' },
  { label: 'About Us', href: '#about' },
  { label: 'Academics', href: '#academics' },
  { label: 'Admissions', href: '#admissions' },
  { label: 'Gallery', href: '#gallery' },
  { label: 'Contact', href: '#contact' },
];

export const SchoolHomepage: React.FC<SchoolHomepageProps> = ({ onPortalLogin }) => {
  const { darkMode, toggleDarkMode } = useERP();

  return (
  <div className="min-h-screen overflow-x-hidden bg-white text-slate-900 dark:bg-slate-950 dark:text-white">
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2.5 sm:px-6 lg:flex-nowrap lg:px-8">
        <a href="#home" className="flex min-w-0 items-center gap-3" aria-label={`${schoolName} homepage`}>
          <SchoolLogo size="sm" />
          <span className="min-w-0">
            <span className="block text-sm font-bold leading-tight tracking-tight text-[#18214D] dark:text-white sm:text-base">
              Hussain High School
            </span>
            <span className="block text-[11px] leading-tight text-slate-500 sm:text-xs">
              Ali Pur Chatha, Gujranwala
            </span>
          </span>
        </a>
        <nav aria-label="Main navigation" className="order-3 flex w-full gap-1 overflow-x-auto pb-1 text-xs font-medium text-slate-600 dark:text-slate-300 lg:order-none lg:w-auto lg:pb-0">
          {navigation.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="shrink-0 rounded-lg px-2.5 py-2 transition-colors hover:bg-slate-100 hover:text-[#18214D] dark:hover:bg-slate-800 dark:hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#315EFB]"
            >
              {item.label}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2 lg:ml-0">
          <button
            type="button"
            onClick={toggleDarkMode}
            aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
            title={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onPortalLogin}
            className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg bg-[#18214D] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#26356F] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#315EFB]"
          >
            School Portal <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>

    <main>
      <section id="home" className="relative isolate scroll-mt-28 overflow-hidden bg-[#111A43] text-white">
        <div className="absolute inset-0 -z-10 opacity-20" aria-hidden="true">
          <div className="absolute -right-24 -top-40 h-[32rem] w-[32rem] rounded-full border border-[#D6B35E]/50" />
          <div className="absolute -right-8 -top-24 h-[26rem] w-[26rem] rounded-full border border-white/20" />
          <div className="absolute bottom-0 left-0 h-px w-full bg-gradient-to-r from-transparent via-[#D6B35E] to-transparent" />
        </div>
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[1.15fr_0.85fr] lg:gap-16 lg:px-8 lg:py-24">
          <div className="max-w-3xl">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-[11px] font-medium text-blue-100">
              <MapPin className="h-3.5 w-3.5 text-[#E2BD67]" />
              Ali Pur Chatha · Gujranwala
            </div>
            <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-[#E2BD67]">
              Learning · Character · Growth
            </p>
            <h1 className="max-w-3xl text-3xl font-bold leading-tight tracking-[-0.035em] sm:text-4xl lg:text-[3.4rem]">
              Hussain High School
              <span className="mt-2 block text-xl font-medium leading-snug tracking-normal text-blue-100 sm:text-2xl lg:text-[1.75rem]">
                Ali Pur Chatha, Gujranwala
              </span>
            </h1>
            <p className="mt-6 max-w-2xl text-sm leading-7 text-slate-300 sm:text-base">
              Welcome to our school. We value learning, character development, and the growth of every student.
              Explore school information here or sign in to the school portal.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a
                href="#admissions"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#D6B35E] px-5 text-sm font-semibold text-[#18214D] transition-colors hover:bg-[#E4C878] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                Admissions information <ArrowRight className="h-4 w-4" />
              </a>
              <a
                href="#about"
                className="inline-flex min-h-11 items-center rounded-lg border border-white/25 px-5 text-sm font-semibold text-white transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                About the school
              </a>
            </div>
          </div>
          <div className="mx-auto flex w-full max-w-sm flex-col items-center rounded-[2rem] border border-white/15 bg-white p-5 shadow-[0_24px_80px_rgba(0,0,0,0.25)] sm:p-7">
            <SchoolLogo size="lg" className="h-72 w-60 max-w-full sm:h-80 sm:w-64" />
            <div className="mt-3 flex w-full items-center justify-between border-t border-slate-200 pt-4 text-xs">
              <span className="font-semibold text-[#18214D]">Established</span>
              <span className="font-mono font-bold tracking-widest text-[#A87F25]">1996</span>
            </div>
          </div>
        </div>
      </section>

      <section id="about" className="scroll-mt-28 px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto grid max-w-7xl gap-8 md:grid-cols-[0.7fr_1.3fr] md:items-start">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#A87F25]">About the school</p>
            <h2 className="mt-3 text-2xl font-bold tracking-tight text-[#18214D] dark:text-white sm:text-3xl">
              A place to learn and grow
            </h2>
          </div>
          <div className="max-w-3xl">
            <p className="text-sm leading-7 text-slate-600 dark:text-slate-300 sm:text-base">
              Hussain High School is located in Ali Pur Chatha, Gujranwala. The school crest identifies its
              establishment year as 1996 and carries the motto “WE FULFILL THE DREAMS OF IQBAL”.
            </p>
            <div className="mt-6 inline-flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
              <CalendarDays className="h-5 w-5 text-[#315EFB]" />
              <span>
                <span className="block text-[11px] text-slate-500">Established</span>
                <span className="block text-sm font-semibold text-[#18214D] dark:text-white">1996</span>
              </span>
            </div>
          </div>
        </div>
      </section>

      <section id="academics" className="scroll-mt-28 border-y border-slate-200 bg-slate-50 px-5 py-16 dark:border-slate-800 dark:bg-slate-900/50 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-7xl">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#A87F25]">Academics</p>
            <h2 className="mt-3 text-2xl font-bold tracking-tight text-[#18214D] dark:text-white sm:text-3xl">
              Learning information
            </h2>
            <p className="mt-3 text-sm leading-7 text-slate-600 dark:text-slate-300">
              Confirmed classes, subjects, and academic programme details can be added here by the school administration.
            </p>
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-6">
              <BookOpen className="h-5 w-5 text-[#315EFB]" />
              <h3 className="mt-4 text-sm font-bold text-[#18214D] dark:text-white">Classes and subjects</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
                Public class and subject information will be shared here once confirmed by the school.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-6">
              <School className="h-5 w-5 text-[#168251]" />
              <h3 className="mt-4 text-sm font-bold text-[#18214D] dark:text-white">Student learning</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
                The school portal provides authorized users with access to the academic tools available to their account.
              </p>
              <button type="button" onClick={onPortalLogin} className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#2444A1] hover:underline">
                Open the school portal <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      <section id="admissions" className="scroll-mt-28 px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-6 rounded-3xl bg-[#18214D] p-6 text-white sm:p-9 md:flex-row md:items-center">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#E2BD67]">Admissions</p>
            <h2 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">Admissions information</h2>
            <p className="mt-3 text-sm leading-7 text-blue-100">
              Admission requirements, dates, and application details have not been provided yet. Please contact the
              school office for current information.
            </p>
          </div>
          <a href="#contact" className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-white px-5 text-sm font-semibold text-[#18214D] transition-colors hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
            Contact &amp; location <ArrowRight className="h-4 w-4" />
          </a>
        </div>
      </section>

      <section id="gallery" className="scroll-mt-28 border-y border-slate-200 bg-[#F8FAFD] px-5 py-14 dark:border-slate-800 dark:bg-slate-900/50 sm:px-8 sm:py-16">
        <div className="mx-auto max-w-7xl">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#A87F25]">Gallery</p>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-[#18214D] dark:text-white sm:text-3xl">Life at our school</h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">School photographs will be added when provided by Hussain High School.</p>
            </div>
          </div>
          <div className="mt-7 flex min-h-36 items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-5 text-center dark:border-slate-700 dark:bg-slate-900">
            <p className="max-w-lg text-sm leading-6 text-slate-500 dark:text-slate-400">
              No school photographs have been provided for the gallery yet.
            </p>
          </div>
        </div>
      </section>

      <section id="contact" className="scroll-mt-28 px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto grid max-w-7xl gap-8 md:grid-cols-2 md:items-center">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#A87F25]">Contact &amp; location</p>
            <h2 className="mt-3 text-2xl font-bold tracking-tight text-[#18214D] dark:text-white sm:text-3xl">Visit Hussain High School</h2>
            <p className="mt-3 max-w-xl text-sm leading-7 text-slate-600 dark:text-slate-300">
              For verified contact details, office hours, and the precise campus address, please check with the school administration.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-6">
            <div className="flex items-start gap-3">
              <span className="rounded-xl bg-blue-50 p-2.5 text-[#2444A1]">
                <MapPin className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-[#18214D] dark:text-white">School location</h3>
                <p className="mt-1 text-sm leading-6 text-slate-600 dark:text-slate-300">{schoolLocation}</p>
              </div>
            </div>
            <p className="mt-5 border-t border-slate-100 pt-4 text-xs leading-5 text-slate-500 dark:border-slate-800 dark:text-slate-400">
              Phone, email, office hours, and exact street address will be added after confirmation.
            </p>
          </div>
        </div>
      </section>
    </main>

    <footer className="bg-[#111A43] px-5 py-8 text-white sm:px-8">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <SchoolLogo size="sm" />
          <div>
            <p className="text-sm font-bold">{schoolName}</p>
            <p className="mt-1 text-xs text-slate-300">{schoolLocation}</p>
          </div>
        </div>
        <nav aria-label="Footer navigation" className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-blue-100">
          {navigation.map((item) => (
            <a key={item.href} href={item.href} className="hover:text-white hover:underline">
              {item.label}
            </a>
          ))}
          <button type="button" onClick={onPortalLogin} className="font-semibold text-[#E2BD67] hover:underline">
            School Portal
          </button>
        </nav>
      </div>
      <div className="mx-auto mt-6 max-w-7xl border-t border-white/15 pt-4 text-[11px] text-slate-400">
        © {new Date().getFullYear()} Hussain High School Ali Pur Chatha, Gujranwala
      </div>
    </footer>
  </div>
  );
};
