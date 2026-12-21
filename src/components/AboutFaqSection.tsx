import React from 'react';
import styled from '@emotion/styled';

// Keep in step with the FAQ in public/index.html (JSON-LD and no-JS fallback) and public/llms.txt.
const faq = [
  { q: "What is BravoBall?", a: "BravoBall is a soccer training app for iPhone and Android. You tell it your position, level, goals and weekly schedule, and it builds a personal training plan with follow-along video drills for every session." },
  { q: "Who is BravoBall for?", a: "Youth and teen soccer players who want to train on their own between team practices, and their parents. Players 13 and older can create their own account. Players 12 and under need a parent's or guardian's permission." },
  { q: "How much does BravoBall cost?", a: "BravoBall is free to download and has a free tier. BravoBall Premium costs $9.99 per month or $69.99 per year." },
  { q: "Do I need any equipment?", a: "No. Tell Bravo the space and equipment you have, and it builds sessions to match, whether that is a backyard, a gym or a full field." },
  { q: "What can I do in the app?", a: "Follow a weekly training plan built around your games and practices, build a custom session from 100+ drills, follow along with a video demo and timer for every drill, and track your streak and training calendar." },
  { q: "Is BravoBall available on iPhone and Android?", a: "Yes. BravoBall is on the App Store for iPhone and on Google Play for Android." },
  { q: "Is BravoBall safe for kids?", a: "Players 12 and under can use BravoBall only with a parent's or guardian's permission. We don't send a child's information to analytics or advertising companies, and children are hidden from the public leaderboard by default. See our Children's Privacy notice for details." },
];

export const AboutFaqSection: React.FC = () => (
  <Section aria-labelledby="what-is-bravoball">
    <Heading id="what-is-bravoball">What is BravoBall?</Heading>
    <Lead>
      BravoBall is a soccer training app for iPhone and Android. Tell it your position, level, goals and weekly
      schedule, and it builds a personal training plan with follow-along video drills for every session. It is free
      to download, with a free tier and an optional Premium plan at $9.99 per month or $69.99 per year.
    </Lead>
    <SubHeading>Frequently asked questions</SubHeading>
    {faq.map(({ q, a }) => (
      <Item key={q}>
        <summary>{q}</summary>
        <p>{a}</p>
      </Item>
    ))}
  </Section>
);

const Section = styled.section`
  max-width: 720px;
  margin: 0 auto;
  padding: 4rem 0 2rem;
  font-family: 'Poppins', sans-serif;

  @media (max-width: 768px) {
    padding: 2rem 1rem 1rem;
  }
`;

const Heading = styled.h2`
  font-size: 1.75rem;
  font-weight: 700;
  color: #4b4b4b;
  text-align: center;
  margin: 0 0 0.75rem;
`;

const Lead = styled.p`
  font-size: 1.05rem;
  line-height: 1.6;
  color: #777;
  text-align: center;
  margin: 0 auto 2.5rem;
`;

const SubHeading = styled.h3`
  font-size: 1.2rem;
  font-weight: 700;
  color: #4b4b4b;
  margin: 0 0 1rem;
`;

const Item = styled.details`
  border-bottom: 1px solid #e5e5e5;
  padding: 0.9rem 0;

  summary {
    cursor: pointer;
    font-weight: 600;
    color: #4b4b4b;
  }

  p {
    margin: 0.6rem 0 0;
    line-height: 1.6;
    color: #777;
  }
`;
