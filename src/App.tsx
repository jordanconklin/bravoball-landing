import React from 'react';
import { useRive } from 'rive-react';
import styled from '@emotion/styled';
import { Layout, Fit, Alignment } from 'rive-react';
import { BrowserRouter as Router, Routes, Route, Link } from 'react-router-dom';
import { SignUpPage } from './SignUp';
import { FeatureSection } from './components/FeatureSection';
import { BenefitCard } from './components/BenefitCard';
import { PathIcon, SessionIcon, FollowAlongIcon, CalendarIcon, PawIcon } from './components/Icons';
import PrivacyPolicy from './components/PrivacyPolicy';
import ReleaseNotes from './components/ReleaseNotes';
import DeleteAccountInfo from './components/DeleteAccountInfo';
import TermsOfService from './components/TermsOfService';
import ChildrenPrivacyNotice from './components/ChildrenPrivacyNotice';
import MentalTrainingQuizPage from './features/mentalTraining/MentalTrainingQuizPage';

type ButtonProps =
  | (React.ButtonHTMLAttributes<HTMLButtonElement> & { as?: 'button'; to?: string })
  | (React.AnchorHTMLAttributes<HTMLAnchorElement> & { as: 'a'; href: string });

function App() {
  const { RiveComponent } = useRive({
    src: 'Bravo_Panting.riv',
    autoplay: true,
    stateMachines: 'State Machine 1',
    animations: 'Panting',
    layout: new Layout({ fit: Fit.Contain, alignment: Alignment.Center }),
  });

  const benefits = [
    {
      icon: <PathIcon />,
      title: 'Your Own Plan',
      description: 'A weekly plan built around your games and practices',
      color: '#D99A1E', shade: '#F9CC53', tint: '#FFF6DD',
    },
    {
      icon: <SessionIcon />,
      title: 'Sessions in Seconds',
      description: 'Pick your skills, time and gear. Bravo builds the rest',
      color: '#60AE17', shade: '#70D412', tint: '#EDF9E0',
    },
    {
      icon: <FollowAlongIcon />,
      title: 'Follow-Along Drills',
      description: 'Video demos with a timer for every set',
      color: '#5FA3D6', shade: '#86C9F7', tint: '#E7F4FD',
    },
    {
      icon: <CalendarIcon />,
      title: 'Every Rep Counts',
      description: 'Streaks, a training calendar, and saved progress',
      color: '#E07A12', shade: '#FA8211', tint: '#FFF0E0',
    }
  ];

  const features = [
    {
      imageSrc: '/screens/training-plan-path.webp',
      imageAlt: 'BravoBall training plan: today\'s drills laid out as a path on a soccer field, two drills checked off and the next one ready, with Bravo the dog announcing the day\'s focus',
      eyebrow: { icon: <PathIcon size={18} />, text: 'Training plan' },
      title: 'Follow Your Path',
      description: 'Tell Bravo your position, level, goals and weekly schedule. You get a training plan built around your games and team practices, with each day laid out as a path of drills. Tap play and go.',
      blobColor: '#FFF3D1',
      isReversed: false
    },
    {
      imageSrc: '/screens/session-generator.webp',
      imageAlt: 'BravoBall Customize Session screen with focus skills, training preferences and a list of drills',
      eyebrow: { icon: <SessionIcon size={18} />, text: 'Session generator' },
      title: 'Build Any Session',
      description: 'Want something different today? Pick your focus skills, how long you have, and the space and equipment you\'ve got. Remove drills, or add more from 100+ drills in the library or straight from your favorites.',
      blobColor: '#EDF9E0',
      isReversed: true
    },
    {
      imageSrc: '/screens/drill-follow-along.webp',
      imageAlt: 'BravoBall drill screen with a video demo, set and rep counts, and a countdown timer',
      eyebrow: { icon: <FollowAlongIcon size={18} />, text: 'Follow along' },
      title: 'Train Along Every Drill',
      description: 'Every drill comes with a video demo, sets, reps and a timer, so you always know what to do next. Have to stop early? Finished drills are saved, and you pick up right where you left off.',
      blobColor: '#E7F4FD',
      isReversed: false
    },
    {
      imageSrc: '/screens/progress-calendar.webp',
      imageAlt: 'BravoBall plan calendar: weeks of training, practice, game and recovery days, each week with its own focus, and today showing 2 of 5 drills done',
      eyebrow: { icon: <CalendarIcon size={18} />, text: 'Calendar & progress' },
      title: 'See Your Whole Plan',
      description: 'Your plan calendar shows every training day, team practice, game and recovery day, and each week has its own focus. Tap a day to change it. Days you started show how far you got, and your streak grows every day you train.',
      blobColor: '#FFF0E0',
      isReversed: true
    },
    {
      imageSrc: '/screens/profile.webp',
      imageAlt: 'BravoBall profile screen with an avatar, username, saved drills and friends',
      eyebrow: { icon: <PawIcon size={18} />, text: 'Your profile' },
      title: 'Make It Yours',
      description: 'Pick an avatar and username, keep your favorite drills in Saved Drills, add friends, and climb the leaderboard. Bravo the dog is with you the whole way, cheering on every session.',
      blobColor: '#FFF3D1',
      isReversed: false
    }
  ];

  return (
    <Router>
      <Container>
        <Nav>
          <NavGroup>
            <Link to="/" style={{ display: 'flex', alignItems: 'center', textDecoration: 'none' }}>
              <LogoWrapper>
                <img src="/bravo_head.png" alt="Bravo" />
              </LogoWrapper>
              <Logo>BravoBall</Logo>
            </Link>
          </NavGroup>
          <NavEnd>
            <NavLink to="/">Home</NavLink>
            <a href="https://apps.apple.com/us/app/bravoball/id6746950846" target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none', padding: '0.5rem 1rem', fontFamily: 'Poppins, sans-serif', fontWeight: 600, fontSize: '0.9rem', color: '#4b4b4b', transition: 'color 0.2s ease' }}>Download</a>
          </NavEnd>
        </Nav>
        <MainContent>
          <Routes>
            <Route path="/signup" element={<SignUpPage />} />
            <Route path="/privacy" element={<PrivacyPolicy />} />
            <Route path="/privacy/children" element={<ChildrenPrivacyNotice />} />
            <Route path="/terms" element={<TermsOfService />} />
            <Route path="/issues" element={<ReleaseNotes />} />
            <Route path="/delete-account-info" element={<DeleteAccountInfo />} />
            <Route path="/mental-training-demo" element={<MentalTrainingQuizPage />} />
            <Route path="/" element={
              <>
                <HeroSection>
                  <div>
                    <MainHeading>Your personal soccer training coach</MainHeading>
                    <HeroSubheading>Training plans and drills built for your game. Any place, any equipment, with Bravo cheering you on.</HeroSubheading>
                    <DownloadButtons>
                      <GetStartedButton as="a" href="https://apps.apple.com/us/app/bravoball/id6746950846" target="_blank" rel="noopener noreferrer">Download for iOS</GetStartedButton>
                      <GetStartedButton as="a" href="https://play.google.com/store/apps/details?id=com.bravoball.app.bravoball_flutter" target="_blank" rel="noopener noreferrer">Download for Android</GetStartedButton>
                    </DownloadButtons>
                  </div>
                  <AnimationWrapper>
                    <RiveComponent />
                  </AnimationWrapper>
                </HeroSection>

                <BenefitsSection>
                  {benefits.map((benefit, index) => (
                    <BenefitCard
                      key={index}
                      icon={benefit.icon}
                      title={benefit.title}
                      description={benefit.description}
                      color={benefit.color}
                      shade={benefit.shade}
                      tint={benefit.tint}
                    />
                  ))}
                </BenefitsSection>

                {features.map((feature, index) => (
                  <FeatureSection
                    key={index}
                    imageSrc={feature.imageSrc}
                    imageAlt={feature.imageAlt}
                    eyebrow={feature.eyebrow}
                    title={feature.title}
                    description={feature.description}
                    blobColor={feature.blobColor}
                    isReversed={feature.isReversed}
                  />
                ))}

                <CTASection>
                  <CTAImageWrapper>
                    <img src="/bravo_head.png" alt="Bravo" />
                  </CTAImageWrapper>
                  <CTATitle>Ready to transform your game?</CTATitle>
                  <DownloadButtons>
                    <GetStartedButton as="a" href="https://apps.apple.com/us/app/bravoball/id6746950846" target="_blank" rel="noopener noreferrer">Download for iOS</GetStartedButton>
                    <GetStartedButton as="a" href="https://play.google.com/store/apps/details?id=com.bravoball.app.bravoball_flutter" target="_blank" rel="noopener noreferrer">Download for Android</GetStartedButton>
                  </DownloadButtons>
                </CTASection>
              </>
            } />
          </Routes>
          <Footer>
            <FooterLinks>
              <FooterLink to="/privacy">Privacy Policy</FooterLink>
              <FooterLink to="/privacy/children">Children's Privacy</FooterLink>
              <FooterLink to="/terms">Terms of Service</FooterLink>
              <FooterLink to="/issues">Known Issues</FooterLink>
              <FooterLink to="/delete-account-info">Delete Account</FooterLink>
            </FooterLinks>
            <Copyright>© {new Date().getFullYear()} BravoBall. All rights reserved.</Copyright>
          </Footer>
        </MainContent>
      </Container>
    </Router>
  );
}

const Container = styled.div`
  min-height: 100vh;
  background-color: #fff;
  color: #4b4b4b;
  font-family: 'Poppins', -apple-system, system-ui, BlinkMacSystemFont, sans-serif;
  overflow-x: hidden;
  padding: 0;
  width: 100%;
  position: relative;
`;

const Nav = styled.nav`
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.75rem 48px;
  background-color: #fff;
  border-bottom: 1px solid #e5e5e5;
  z-index: 1000;

  max-width: 800;
  margin: 0 auto;
  padding: 0.75rem 15%;

  @media (max-width: 768px) {
    padding: 0.75rem 1.25rem;
  }
`;

const NavGroup = styled.div`
  display: flex;
  align-items: center;
  gap: 0.25rem;
  margin-left: 0;

  @media (max-width: 768px) {
    gap: 0.5rem;
  }
`;

const NavEnd = styled.div`
  display: flex;
  gap: 1rem;
  margin-right: 0;
`;

const LogoWrapper = styled.div`
  height: 40px;
  margin-top: 2px;
  
  img {
    height: 100%;
    width: auto;
  }
`;

const Logo = styled.div`
  font-size: 1.5rem;
  font-weight: 400;
  font-family: 'Potta One', cursive;
  color: #F6C356;
  display: flex;
  align-items: center;
`;

const MainContent = styled.main`
  max-width: 1080px;
  margin: 0 auto;
  padding: 72px 24px 0;
  background-color: #fff;
`;

const HeroSection = styled.div`
  padding: 6rem 0 8rem;
  display: grid;
  grid-template-columns: 1fr 1fr;
  align-items: center;
  gap: 3rem;
  margin: 0 auto;
  max-width: 960px;
  direction: rtl;

  > div {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
  }

  > * {
    direction: ltr;
  }
  
  @media (max-width: 768px) {
    grid-template-columns: 1fr;
    padding: 4rem 1rem;
    text-align: center;
    gap: 1rem;
    direction: ltr;

    display: flex;
    flex-direction: column-reverse;
  }
`;

const MainHeading = styled.h1`
  font-size: 2rem;
  font-weight: 700;
  font-family: 'Poppins', sans-serif;
  color: #4b4b4b;
  margin-bottom: 0.75rem;
  line-height: 1.2;
  text-align: center;

  @media (max-width: 768px) {
    font-size: 1.6rem;
  }
`;

const HeroSubheading = styled.p`
  font-size: 1.05rem;
  font-family: 'Poppins', sans-serif;
  color: #777;
  line-height: 1.5;
  max-width: 400px;
  margin: 0 auto 2rem;
  text-align: center;
`;

const AnimationWrapper = styled.div`
  height: 360px;
  width: 100%;
  display: flex;
  justify-content: center;
  align-items: center;
  
  canvas {
    width: 100% !important;
    height: 100% !important;
    max-width: 450px;
    object-fit: contain;
  }
  
  @media (max-width: 768px) {
    height: 280px;
    margin-bottom: 2rem;
    
    canvas {
      max-width: 360px;
    }
  }
`;

const Button = styled.button<ButtonProps>`
  display: inline-block;
  width: auto;
  padding: 1.2rem;
  border-radius: 12px;
  font-size: 1.1rem;
  font-weight: 600;
  margin-bottom: 1rem;
  cursor: pointer;
  transition: all 0.2s ease;
  text-transform: none;
  text-decoration: none;
`;

const GetStartedButton = styled(Button)`
  background-color: #F6C356;
  color: #fff;
  border: none;
  padding: 0.875rem 1.75rem;
  font-family: 'Poppins', sans-serif;
  font-weight: 700;
  font-size: 1rem;
  border-radius: 10px;
  margin: 0 auto;
  box-shadow: 0 4px 0 #DAA520;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 140px;
  
  &:hover {
    transform: translateY(-1px);
    background-color: #FDDA0D;
    color: #fff;
    text-decoration: none;
  }
  
  &:active {
    transform: translateY(2px);
    box-shadow: 0 2px 0 #FDDA0D;
  }

  @media (max-width: 768px) {
    padding: 0.75rem 1.5rem;
    font-size: 0.875rem;
    min-width: 120px;
  }
`;

const DownloadButtons = styled.div`
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0.75rem;
  width: fit-content;
  margin: 0 auto;

  > * {
    width: 100%;
    margin: 0;
  }
`;

const NavLink = styled(Link)`
  text-decoration: none;
  padding: 0.5rem 1rem;
  font-family: 'Poppins', sans-serif;
  font-weight: 600;
  font-size: 0.9rem;
  color: #4b4b4b;
  transition: color 0.2s ease;

  &:hover {
    color: #F6C356;
  }
`;

const BenefitsSection = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  padding: 3rem 2rem;
  margin: 0 auto;
  max-width: 960px;
  border-top: 1px solid #e5e5e5;
  border-bottom: 1px solid #e5e5e5;
  background: #fff;
  
  @media (max-width: 768px) {
    flex-direction: column;
    gap: 2rem;
  }
`;

const Footer = styled.footer`
  text-align: center;
  padding: 2rem 0;
  margin-top: 1rem;
  border-top: 1px solid #EEEEEE;

  @media (max-width: 768px) {
    padding: 1.5rem 0;
    margin-top: 0.5rem;
  }
`;

const Copyright = styled.p`
  color: #999;
  font-size: 0.875rem;
  margin-top: 1rem;
`;

const CTASection = styled.section`
  text-align: center;
  padding: 8rem 2rem;
  background: #fff;
  margin: 0;
  position: relative;

  @media (max-width: 768px) {
    padding: 3rem 1rem;
  }
`;

const CTAImageWrapper = styled.div`
  width: 140px;
  margin: 0 auto 1.5rem;
  animation: float 3s ease-in-out infinite;
  
  @media (max-width: 768px) {
    width: 100px;
    margin-bottom: 1rem;
  }
  
  img {
    width: 100%;
    height: auto;
  }
  
  @keyframes float {
    0% { transform: translateY(0px); }
    50% { transform: translateY(-10px); }
    100% { transform: translateY(0px); }
  }
`;

const CTATitle = styled.h2`
  font-family: 'Poppins', sans-serif;
  font-size: 1.75rem;
  font-weight: 700;
  color: #333;
  margin-bottom: 2rem;

  @media (max-width: 768px) {
    font-size: 1.5rem;
    margin-bottom: 1.5rem;
  }
`;

const FooterLinks = styled.div`
  margin-bottom: 1rem;
`;

const FooterLink = styled(Link)`
  text-decoration: none;
  padding: 0.5rem 1rem;
  font-family: 'Poppins', sans-serif;
  font-weight: 600;
  font-size: 0.9rem;
  color: #4b4b4b;
  transition: color 0.2s ease;

  &:hover {
    color: #F6C356;
  }
`;

export default App;
