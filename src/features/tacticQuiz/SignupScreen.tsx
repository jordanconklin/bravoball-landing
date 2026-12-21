import React, { useMemo, useState } from 'react';
import styled from '@emotion/styled';
import { motion } from 'framer-motion';
import { questionView, viewBoxFor } from './camera';
import { PITCH } from './pitchArt';
import { ALL_MOMENTS, POSITIONS, SOURCE_NOTE } from './moments';
import { StoryModel } from './story';
import { StoryPitch } from './StoryPitch';
import { C, ChunkyButton } from './ui';

interface Props {
  onSubmit: (input: { email: string; position: string; isThirteenOrOlder: boolean }) => Promise<'created' | 'exists' | 'test-copy'>;
  /** Goes to the path: day 1 is open straight away. */
  onStart: () => void;
}

type Status = 'idle' | 'saving' | 'done' | 'test-copy' | 'error';

export function SignupScreen({ onSubmit, onStart }: Props) {
  const [email, setEmail] = useState('');
  const [position, setPosition] = useState('');
  const [isThirteenOrOlder, setIsThirteenOrOlder] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');

  // A still of the first moment's frozen frame: just the dots, no options.
  const teaser = useMemo(() => {
    const model = new StoryModel(ALL_MOMENTS[0]);
    // The app's camera in a 2:3 box, with no buttons on it to keep clear of.
    const cam = { ...questionView(model), clear: [], corner: { w: 0, h: 0 } };
    return { model, view: viewBoxFor(220, 330, cam) };
  }, []);

  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const canSubmit = emailOk && position !== '' && isThirteenOrOlder && status !== 'saving';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (honeypot) {
      setStatus('done');
      return;
    }
    if (!isThirteenOrOlder) {
      setError('You need to be 13 or older to join.');
      return;
    }
    if (!emailOk) {
      setError('Add a valid email to join.');
      return;
    }
    if (!position) {
      setError('Pick your position to join.');
      return;
    }
    if (!canSubmit) return;
    setError('');
    setStatus('saving');
    try {
      const result = await onSubmit({ email: email.trim(), position, isThirteenOrOlder });
      // Same answer for a new and an already-used address, so the form never
      // tells anyone who has signed up.
      setStatus(result === 'test-copy' ? 'test-copy' : 'done');
    } catch {
      setStatus('error');
      setError('Something went wrong. Please try again.');
    }
  };

  if (status === 'done' || status === 'test-copy') {
    return (
      <Wrap>
        <Confirm initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} data-testid="signup-confirmation">
          <img src="/bravo.PNG" alt="Bravo" width={120} height={120} />
          <h1>You're in!</h1>
          <p>Day 1 is open now. Each new day opens 24 hours after you finish one, and we'll email you when it does.</p>
          <ChunkyButton tone="green" onClick={onStart} data-testid="start-day-1">
            Start Day 1
          </ChunkyButton>
          {status === 'test-copy' && <TestNote>Test copy of the page: nothing was saved.</TestNote>}
        </Confirm>
      </Wrap>
    );
  }

  return (
    <Wrap>
      <Kicker>BRAVOBALL · TACTICAL IQ</Kicker>
      <Heading>Can you read the game?</Heading>
      <Lead>
        A one-week tactics test. Five real match moments a day, drawn on a 2D pitch. Pick the move, then watch the real
        play. Start the moment you join.
      </Lead>

      <Teaser aria-hidden="true">
        <StoryPitch model={teaser.model} wall={teaser.model.runInClock.wallDuration} revealing={false} view={teaser.view} widthPx={150} optionsIn={0} pulse={0} />
      </Teaser>

      <Form onSubmit={submit} noValidate>
        <Label htmlFor="tq-email">Email</Label>
        <Input
          id="tq-email"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <Label htmlFor="tq-position">Your position</Label>
        <Select id="tq-position" value={position} onChange={(e) => setPosition(e.target.value)} required>
          <option value="" disabled>
            Pick your position
          </option>
          {POSITIONS.map((p) => (
            <option key={p.code} value={p.code}>
              {p.label}
            </option>
          ))}
        </Select>
        <Hidden aria-hidden="true">
          <label htmlFor="tq-website">Website</label>
          <input id="tq-website" tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
        </Hidden>
        <Check>
          <input
            type="checkbox"
            checked={isThirteenOrOlder}
            onChange={(e) => setIsThirteenOrOlder(e.target.checked)}
            required
            data-testid="age-check"
          />
          <span>I am 13 or older</span>
        </Check>
        {error && (
          <ErrorText role="alert" data-testid="signup-error">
            {error}
          </ErrorText>
        )}
        <ChunkyButton type="submit" tone="green" disabled={status === 'saving'} data-testid="join">
          {status === 'saving' ? 'Joining...' : 'Join the test'}
        </ChunkyButton>
        <Small>
          We only use your email to send you each day's link during the test, and you can unsubscribe from any email. See
          our <a href="/privacy">privacy policy</a>.
        </Small>
      </Form>
      <Source>{SOURCE_NOTE}</Source>
    </Wrap>
  );
}

const Wrap = styled.div`
  padding: 28px 22px 36px;
  display: flex;
  flex-direction: column;
`;

const Kicker = styled.div`
  color: ${C.textSecondary};
  font-weight: 700;
  font-size: 0.78rem;
  letter-spacing: 0.18em;
`;

const Heading = styled.h1`
  margin: 6px 0 8px;
  font-size: 2rem;
  line-height: 1.15;
  font-weight: 800;
`;

const Lead = styled.p`
  margin: 0 0 18px;
  font-size: 1.05rem;
  line-height: 1.5;
  color: #55555f;
`;

const Teaser = styled.div`
  align-self: center;
  width: 150px;
  aspect-ratio: 2 / 3;
  border-radius: 22px;
  overflow: hidden;
  border-bottom: 8px solid ${C.bark};
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.16);
  background: ${PITCH.grassDark};
  margin-bottom: 22px;
`;

const Form = styled.form`
  display: grid;
  gap: 8px;
`;

const Label = styled.label`
  font-weight: 700;
  margin-top: 6px;
`;

const fieldCss = `
  font-family: inherit;
  font-size: 1.05rem;
  padding: 14px 16px;
  border-radius: 16px;
  border: 2px solid ${C.border};
  background: ${C.surface};
  color: ${C.text};
  width: 100%;
  box-sizing: border-box;
  &:focus {
    outline: none;
    border-color: ${C.blue};
    background: #fff;
  }
`;

const Input = styled.input`
  ${fieldCss}
`;

const Select = styled.select`
  ${fieldCss}
  appearance: none;
  background-image: linear-gradient(45deg, transparent 50%, #8e8e99 50%), linear-gradient(135deg, #8e8e99 50%, transparent 50%);
  background-position: calc(100% - 22px) 52%, calc(100% - 16px) 52%;
  background-size: 6px 6px, 6px 6px;
  background-repeat: no-repeat;
`;

const Hidden = styled.div`
  position: absolute;
  left: -9999px;
  width: 1px;
  height: 1px;
  overflow: hidden;
`;

const Check = styled.label`
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 12px 0 8px;
  font-weight: 700;
  cursor: pointer;
  input {
    width: 24px;
    height: 24px;
    accent-color: ${C.green};
  }
`;

const ErrorText = styled.div`
  color: ${C.red};
  font-weight: 600;
`;

const Small = styled.p`
  margin: 10px 0 0;
  color: ${C.textSecondary};
  font-size: 0.85rem;
  line-height: 1.5;
  a {
    color: inherit;
  }
`;

const Source = styled.p`
  margin: 22px 0 0;
  color: ${C.textSecondary};
  font-size: 0.75rem;
  line-height: 1.4;
  text-align: center;
`;

const TestNote = styled.p`
  color: ${C.red} !important;
  font-weight: 700;
`;

const Confirm = styled(motion.div)`
  margin-top: 18vh;
  text-align: center;
  h1 {
    font-size: 2rem;
    margin: 16px 0 8px;
  }
  p {
    font-size: 1.1rem;
    color: #55555f;
    line-height: 1.5;
  }
  button {
    margin-top: 10px;
  }
`;
