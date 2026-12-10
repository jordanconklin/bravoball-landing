import React from 'react';
import { render, screen } from '@testing-library/react';
import App from './App';

// Rive draws on a canvas, which jsdom does not have.
jest.mock('rive-react', () => ({
  useRive: () => ({ RiveComponent: () => null }),
  Layout: function Layout() {},
  Fit: { Contain: 'contain' },
  Alignment: { Center: 'center' },
}));

jest.mock('./lib/supabase', () => ({ supabase: {} }));

// framer-motion's whileInView needs IntersectionObserver, which jsdom lacks.
beforeAll(() => {
  class NoopObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  Object.assign(window, { IntersectionObserver: NoopObserver });
});

test('renders the landing page with the store links', () => {
  render(<App />);
  expect(screen.getAllByText(/Download for iOS/i).length).toBeGreaterThan(0);
});
