// jest-dom adds custom jest matchers for asserting on DOM nodes.
// allows you to do things like:
// expect(element).toHaveTextContent(/react/i)
// learn more: https://github.com/testing-library/jest-dom
import '@testing-library/jest-dom';

// react-router 7 needs TextEncoder, which jsdom under Jest 27 lacks.
import { TextDecoder, TextEncoder } from 'util';
Object.assign(global, { TextDecoder, TextEncoder });

// The analytics hash uses crypto.subtle, which jsdom under Jest 27 lacks.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { webcrypto } = require('crypto');
if (!(globalThis.crypto && globalThis.crypto.subtle)) {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
}
