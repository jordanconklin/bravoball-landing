import React, { useState } from 'react';
import styled from '@emotion/styled';
import { motion } from 'framer-motion';
import { Progress } from './progress';
import { TOTAL_DAYS } from './config';
import { momentsForDay } from './moments';
import { cleanLink, dayScore, resultSquares, shareScore, shareText } from './share';
import { C, ChunkyButton } from './ui';

interface Props {
  day: number;
  progress: Progress;
  signedUp: boolean;
  onShare: (method: string, score: number) => void;
  onBack: () => void;
}

export function DayCompleteScreen({ day, progress, signedUp, onShare, onBack }: Props) {
  const [copied, setCopied] = useState<string | null>(null);
  const [manual, setManual] = useState<string | null>(null);
  const score = dayScore(progress, day);
  const outOf = momentsForDay(day).length;
  const last = day >= TOTAL_DAYS;

  const share = async () => {
    const text = shareText(progress, day, cleanLink());
    const method = await shareScore(text);
    onShare(method, score);
    if (method === 'clipboard') setCopied('Copied! Paste it anywhere.');
    if (method === 'none') {
      setCopied('Copy your score from here:');
      setManual(text);
    }
  };

  return (
    <Wrap data-testid="day-complete">
      <motion.img
        src="/bravo.PNG"
        alt="Bravo"
        width={132}
        height={132}
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: [20, -14, 0], opacity: 1 }}
        transition={{ duration: 0.7 }}
      />
      <Heading>{last ? 'Test week complete!' : `Day ${day} done!`}</Heading>
      <ScoreCard>
        <Big>
          {score}
          <small> / {outOf}</small>
        </Big>
        <div>pro moves today</div>
        <Squares aria-label={`${score} of ${outOf} best moves`}>{resultSquares(progress, day)}</Squares>
      </ScoreCard>

      {last ? (
        <Tomorrow>
          <strong>That was the last day.</strong>
          <span>Thanks for playing the test week. Bravo is taking notes.</span>
        </Tomorrow>
      ) : (
        <Tomorrow data-testid="tomorrow">
          <strong>Day {day + 1} unlocks tomorrow</strong>
          <span>Stay tuned. {signedUp ? "We'll email you the link." : 'Come back tomorrow for new plays.'}</span>
        </Tomorrow>
      )}

      <Actions>
        <ChunkyButton tone="yellow" onClick={share} data-testid="share">
          Share my score
        </ChunkyButton>
        {copied && <Copied role="status">{copied}</Copied>}
        {manual && (
          <ManualCopy readOnly value={manual} rows={4} onFocus={(e) => e.currentTarget.select()} aria-label="Your score to copy" />
        )}
        <ChunkyButton tone="gray" onClick={onBack}>
          Back to the path
        </ChunkyButton>
      </Actions>
    </Wrap>
  );
}

const Wrap = styled.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 40px 22px 28px;
  text-align: center;
`;

const Heading = styled.h1`
  margin: 14px 0 18px;
  font-size: 2rem;
  font-weight: 800;
`;

const ScoreCard = styled.div`
  width: 100%;
  padding: 18px;
  border-radius: 24px;
  border: 2px solid ${C.border};
  box-shadow: 0 5px 0 ${C.border};
  color: ${C.textSecondary};
  font-weight: 700;
`;

const Big = styled.div`
  font-size: 3.4rem;
  font-weight: 800;
  color: ${C.text};
  line-height: 1;
  small {
    font-size: 1.6rem;
    color: ${C.textSecondary};
  }
`;

const Squares = styled.div`
  font-size: 1.7rem;
  margin-top: 10px;
  letter-spacing: 4px;
`;

const Tomorrow = styled.div`
  margin: 22px 0;
  padding: 16px 18px;
  width: 100%;
  border-radius: 20px;
  background: #fff8e1;
  display: grid;
  gap: 4px;
  strong {
    font-size: 1.25rem;
  }
  span {
    color: #6b6b75;
    font-weight: 600;
  }
`;

const Actions = styled.div`
  width: 100%;
  display: grid;
  gap: 16px;
  margin-top: auto;
`;

const ManualCopy = styled.textarea`
  font-family: inherit;
  font-size: 0.95rem;
  padding: 10px 12px;
  border-radius: 14px;
  border: 2px solid ${C.border};
  resize: none;
`;

const Copied = styled.div`
  color: ${C.greenText};
  font-weight: 700;
`;
