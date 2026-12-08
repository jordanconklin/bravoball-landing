import React from 'react';

// Line icons for the landing page, drawn in the same rounded, outlined style as
// the icons in the BravoBall app. They inherit their color from `currentColor`.

type IconProps = { size?: number };

const Svg: React.FC<IconProps & { children: React.ReactNode }> = ({ size = 32, children }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 32 32"
    fill="none"
    stroke="currentColor"
    strokeWidth={2.4}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);

// A winding dashed path with three stops, like the plan path in the app.
export const PathIcon: React.FC<IconProps> = (props) => (
  <Svg {...props}>
    <path d="M9 24.5Q23 24.5 23 16T9 7.5" strokeDasharray="2.2 3.4" />
    <circle cx="9" cy="24.5" r="3.6" fill="currentColor" />
    <circle cx="23" cy="16" r="3.6" fill="#fff" />
    <circle cx="23" cy="16" r="3.6" fill="currentColor" fillOpacity={0.2} />
    <circle cx="9" cy="7.5" r="3.6" fill="#fff" />
    <circle cx="9" cy="7.5" r="3.6" fill="currentColor" fillOpacity={0.2} />
  </Svg>
);

// Sliders with a sparkle: build your own session.
export const SessionIcon: React.FC<IconProps> = (props) => (
  <Svg {...props}>
    <path d="M5 9h10M21 9h2" />
    <circle cx="18" cy="9" r="3" />
    <path d="M5 18h3M14 18h9" />
    <circle cx="11" cy="18" r="3" />
    <path d="M5 26h8" />
    <path d="M23 21.5l1.1 2.4 2.4 1.1-2.4 1.1-1.1 2.4-1.1-2.4-2.4-1.1 2.4-1.1z" fill="currentColor" strokeWidth={1.4} />
  </Svg>
);

// Play button inside a phone-like frame: follow-along drills.
export const FollowAlongIcon: React.FC<IconProps> = (props) => (
  <Svg {...props}>
    <rect x="4" y="6" width="24" height="17" rx="4.5" />
    <path d="M14 11.2v6.6l5.5-3.3z" fill="currentColor" />
    <path d="M9 27.5h14" />
  </Svg>
);

// Calendar with a check: progress and streaks.
export const CalendarIcon: React.FC<IconProps> = (props) => (
  <Svg {...props}>
    <rect x="4.5" y="6.5" width="23" height="21" rx="4.5" />
    <path d="M4.5 12.5h23M11 4v5M21 4v5" />
    <path d="M11.5 20l3 3 6-6" />
  </Svg>
);

// Heart: favorite drills.
export const HeartIcon: React.FC<IconProps> = (props) => (
  <Svg {...props}>
    <path d="M16 26.5S4.5 20 4.5 12.2A5.7 5.7 0 0 1 16 9.4a5.7 5.7 0 0 1 11.5 2.8C27.5 20 16 26.5 16 26.5z" />
  </Svg>
);

// Paw print: Bravo the dog.
export const PawIcon: React.FC<IconProps> = (props) => (
  <Svg {...props}>
    <path d="M16 15.5c-4 0-7.5 4.6-7.5 7.6 0 2.4 2 3.4 4 3.4 1.5 0 2.3-.8 3.5-.8s2 .8 3.5.8c2 0 4-1 4-3.4 0-3-3.5-7.6-7.5-7.6z" fill="currentColor" fillOpacity={0.25} />
    <ellipse cx="11.5" cy="8.5" rx="2.2" ry="3" />
    <ellipse cx="20.5" cy="8.5" rx="2.2" ry="3" />
    <ellipse cx="5.8" cy="14.5" rx="2" ry="2.6" />
    <ellipse cx="26.2" cy="14.5" rx="2" ry="2.6" />
  </Svg>
);
