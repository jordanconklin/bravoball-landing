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

const wiggle = keyframes`
  0% { transform: translateY(-4px) rotate(0deg); }
  30% { transform: translateY(-4px) rotate(-8deg); }
  60% { transform: translateY(-4px) rotate(6deg); }
  100% { transform: translateY(-4px) rotate(0deg); }
`;

const BenefitIcon = styled.div`
  width: 64px;
  height: 64px;
  margin: 0 auto 1rem;
  border-radius: 18px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.2s ease;
`;

const Benefit = styled.div`
  text-align: center;
  padding: 1rem;
  flex: 1;
  max-width: 220px;

  &:hover .benefit-icon {
    animation: ${wiggle} 0.5s ease-in-out forwards;
  }

  @media (prefers-reduced-motion: reduce) {
    &:hover .benefit-icon {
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
`;

const BenefitText = styled.p`
  font-family: 'Poppins', sans-serif;
  font-size: 0.875rem;
  font-weight: 400;
  color: #777;
  line-height: 1.5;
`;
