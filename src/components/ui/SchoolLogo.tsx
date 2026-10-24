import React from 'react';

interface SchoolLogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

const dimensions = {
  sm: 'h-10 w-9',
  md: 'h-14 w-12',
  lg: 'h-24 w-20',
};

export const SchoolLogo: React.FC<SchoolLogoProps> = ({ className = '', size = 'md' }) => (
  <img
    src="/assets/branding/hussain-high-school-logo.png"
    alt="Hussain High School crest, established 1996, with the motto WE FULFILL THE DREAMS OF IQBAL"
    className={`shrink-0 object-contain ${dimensions[size]} ${className}`}
  />
);
