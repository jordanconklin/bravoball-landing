import React from 'react';
import styled from '@emotion/styled';
import { keyframes } from '@emotion/react';

interface BenefitCardProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  // Tile colors, so each card can use a different brand color.
  color?: string;
  shade?: string;
  tint?: string;
}

export const BenefitCard: React.FC<BenefitCardProps> = ({
  icon,
  title,
  description,
  color = '#F6C356',
  shade = '#E5A93A',
  tint = '#FFF6DD',
}) => {
  return (
    <Benefit>
      <BenefitIcon className="benefit-icon" style={{ color, background: tint, boxShadow: `0 4px 0 ${shade}` }}>
        {icon}
      </BenefitIcon>
      <BenefitTitle>{title}</BenefitTitle>
      <BenefitText>{description}</BenefitText>
    </Benefit>
  );
};

// Rotation only, so the lift (a separate translate) can ease in and out.
const wiggle = keyframes`
  0% { rotate: 0deg; }
  30% { rotate: -8deg; }
  60% { rotate: 6deg; }
  100% { rotate: 0deg; }
`;

const BenefitIcon = styled.div`
  width: 64px;
  height: 64px;
  margin: 0 auto 1rem;
  border-radius: 18px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: translate 0.2s ease;

  @media (max-width: 768px) {
    width: 56px;
    height: 56px;
    margin-bottom: 0.75rem;
  }
`;

const Benefit = styled.div`
  text-align: center;
  padding: 1rem;
  flex: 1;
  max-width: 220px;

  @media (max-width: 768px) {
    padding: 0.75rem 1rem;
  }

  &:hover .benefit-icon {
    translate: 0 -4px;
    animation: ${wiggle} 0.5s ease-in-out;
  }

  @media (prefers-reduced-motion: reduce) {
    &:hover .benefit-icon {
      translate: none;
      animation: none;
    }
  }
`;

const BenefitTitle = styled.h3`
  font-family: 'Poppins', sans-serif;
  font-size: 1rem;
  font-weight: 700;
  color: #4b4b4b;
  margin-bottom: 0.5rem;

  @media (max-width: 768px) {
    margin-top: 0;
    margin-bottom: 0.25rem;
  }
`;

const BenefitText = styled.p`
  font-family: 'Poppins', sans-serif;
  font-size: 0.875rem;
  font-weight: 400;
  color: #777;
  line-height: 1.5;

  @media (max-width: 768px) {
    margin: 0;
  }
`;
