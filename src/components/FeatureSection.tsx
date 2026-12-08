import React from 'react';
import styled from '@emotion/styled';
import { motion, useReducedMotion } from 'framer-motion';

interface FeatureSectionProps {
  imageSrc: string;
  imageAlt: string;
  title: string;
  description: string;
  // Short label above the title, with an icon.
  eyebrow?: { icon: React.ReactNode; text: string };
  // Background blob color behind the phone.
  blobColor?: string;
  isReversed?: boolean;
}

export const FeatureSection: React.FC<FeatureSectionProps> = ({
  imageSrc,
  imageAlt,
  title,
  description,
  eyebrow,
  blobColor = '#FFF3D1',
  isReversed = false,
}) => {
  const reduceMotion = useReducedMotion();
  const reveal = reduceMotion
    ? {}
    : {
        initial: { opacity: 0, y: 40 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, amount: 0.3 },
      };

  return (
    <FeatureGrid isReversed={isReversed}>
      <FeatureImage>
        <Blob style={{ background: blobColor }} />
        <motion.div {...reveal} transition={{ duration: 0.6, ease: 'easeOut' }} style={{ position: 'relative', zIndex: 1 }}>
          <Phone>
            <img src={imageSrc} alt={imageAlt} loading="lazy" width={1206} height={2622} />
          </Phone>
        </motion.div>
      </FeatureImage>
      <motion.div {...reveal} transition={{ duration: 0.6, delay: 0.1, ease: 'easeOut' }}>
        <FeatureContent>
          {eyebrow && (
            <Eyebrow>
              {eyebrow.icon}
              <span>{eyebrow.text}</span>
            </Eyebrow>
          )}
          <FeatureTitle>{title}</FeatureTitle>
          <FeatureDescription>{description}</FeatureDescription>
        </FeatureContent>
      </motion.div>
    </FeatureGrid>
  );
};

const FeatureGrid = styled.section<{ isReversed: boolean }>`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4rem;
  padding: 4rem 2rem;
  align-items: center;
  max-width: 1080px;
  margin: 0 auto;
  direction: ${props => props.isReversed ? 'rtl' : 'ltr'};

  > * {
    direction: ltr;
  }

  @media (max-width: 768px) {
    grid-template-columns: 1fr;
    text-align: center;
    gap: 2rem;
    padding: 2.5rem 1rem;
    direction: ltr;
  }
`;

const FeatureImage = styled.div`
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.5rem 0;
`;

const Blob = styled.div`
  position: absolute;
  z-index: 0;
  width: 380px;
  height: 380px;
  border-radius: 46% 54% 52% 48% / 55% 45% 55% 45%;
  animation: blob-morph 10s ease-in-out infinite;

  @keyframes blob-morph {
    0%, 100% { border-radius: 46% 54% 52% 48% / 55% 45% 55% 45%; transform: rotate(0deg); }
    50% { border-radius: 55% 45% 44% 56% / 46% 56% 44% 54%; transform: rotate(8deg); }
  }

  @media (max-width: 768px) {
    width: 300px;
    height: 300px;
  }

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;

// A simple phone frame drawn in CSS around a raw app screenshot.
const Phone = styled.div`
  position: relative;
  width: 260px;
  padding: 9px;
  border-radius: 46px;
  background: #1d1d1f;
  box-shadow:
    inset 0 0 0 2px #3a3a3c,
    0 24px 48px rgba(75, 75, 75, 0.18),
    0 6px 14px rgba(75, 75, 75, 0.12);
  transition: transform 0.3s ease;

  &:hover {
    transform: translateY(-6px) rotate(-1deg);
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;

    &:hover {
      transform: none;
    }
  }

  img {
    display: block;
    width: 100%;
    height: auto;
    border-radius: 37px;
  }

  @media (max-width: 768px) {
    width: 230px;
  }
`;

const FeatureContent = styled.div`
  max-width: 440px;

  @media (max-width: 768px) {
    margin: 0 auto;
  }
`;

const Eyebrow = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.35rem 0.85rem 0.35rem 0.6rem;
  margin-bottom: 1rem;
  border-radius: 999px;
  background: #FFF6DD;
  color: #8A5A00;
  font-family: 'Poppins', sans-serif;
  font-size: 0.8rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
`;

const FeatureTitle = styled.h2`
  font-family: 'Potta One', cursive;
  font-size: 2rem;
  font-weight: 400;
  color: #fff;
  margin-bottom: 1.5rem;
  background: linear-gradient(to right, #F6C356, #E5B347);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;

  @media (max-width: 768px) {
    font-size: 1.5rem;
    margin-bottom: 1rem;
  }
`;

const FeatureDescription = styled.p`
  font-family: 'Poppins', sans-serif;
  font-size: 1.15rem;
  line-height: 1.6;
  color: #777;
  max-width: 700px;
  margin: 0 auto;

  @media (max-width: 768px) {
    font-size: 1rem;
    line-height: 1.5;
  }
`;
