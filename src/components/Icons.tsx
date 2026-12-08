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
