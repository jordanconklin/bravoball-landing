import styled from '@emotion/styled';

// The app's look: Poppins, chunky buttons with a darker bottom edge.
export const C = {
  text: '#2B2B33',
  textSecondary: '#8E8E99',
  border: '#E3E4EA',
  surface: '#F2F3F7',
  green: '#70D412',
  greenEdge: '#5A9F12',
  greenText: '#3DAA2E',
  yellow: '#F9CC53',
  yellowEdge: '#D99A1E',
  red: '#FF453A',
  redEdge: '#C9302C',
  blue: '#4A8CF0',
  blueEdge: '#2F6CC7',
  bark: '#5C3B1E',
};

export const Screen = styled.div`
  min-height: 100vh;
  min-height: 100dvh;
  background: #ffffff;
  color: ${C.text};
  font-family: 'Poppins', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  display: flex;
  justify-content: center;
  img[alt='Bravo'] {
    border-radius: 50%;
    border: 4px solid #fff;
    background: #f6c455;
    box-shadow: 0 4px 0 rgba(0, 0, 0, 0.12);
    box-sizing: border-box;
  }
`;

export const Column = styled.div`
  width: 100%;
  max-width: 480px;
  min-height: 100vh;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  position: relative;
`;

export const ChunkyButton = styled.button<{ tone?: 'green' | 'yellow' | 'gray' | 'red' }>`
  font-family: inherit;
  font-weight: 700;
  font-size: 1.15rem;
  border: none;
  border-radius: 18px;
  padding: 16px 20px;
  cursor: pointer;
  width: 100%;
  transition: transform 0.08s ease, box-shadow 0.08s ease;
  color: ${({ tone = 'green' }) => (tone === 'gray' ? C.text : '#ffffff')};
  background: ${({ tone = 'green' }) =>
    tone === 'green' ? C.green : tone === 'yellow' ? C.yellow : tone === 'red' ? C.red : C.surface};
  box-shadow: 0 5px 0
    ${({ tone = 'green' }) =>
      tone === 'green' ? C.greenEdge : tone === 'yellow' ? C.yellowEdge : tone === 'red' ? C.redEdge : C.border};
  &:active:not(:disabled) {
    transform: translateY(4px);
    box-shadow: 0 1px 0 transparent;
  }
  &:disabled {
    cursor: default;
    background: #e5e5ea;
    color: #a6a6b0;
    box-shadow: 0 5px 0 #d1d1d6;
  }
  &:focus-visible {
    outline: 3px solid ${C.blue};
    outline-offset: 3px;
  }
`;

export const IconButton = styled.button`
  width: 52px;
  height: 52px;
  flex: none;
  border-radius: 16px;
  border: 2px solid ${C.border};
  background: ${C.surface};
  box-shadow: 0 4px 0 ${C.border};
  display: grid;
  place-items: center;
  cursor: pointer;
  color: #4a4a55;
  &:active {
    transform: translateY(3px);
    box-shadow: 0 1px 0 ${C.border};
  }
`;

export const ProgressTrack = styled.div`
  flex: 1;
  height: 16px;
  background: #e5e5ea;
  border-radius: 999px;
  overflow: hidden;
`;

export const ProgressFill = styled.div<{ value: number }>`
  height: 100%;
  width: ${({ value }) => Math.max(0, Math.min(1, value)) * 100}%;
  min-width: ${({ value }) => (value > 0 ? '16px' : '0')};
  background: linear-gradient(#7ee21e, #62c414);
  border-radius: 999px;
  transition: width 0.4s ease;
`;

export const IconLink = IconButton.withComponent('a');
