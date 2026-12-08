import React, { useState, useEffect } from 'react';
import styled from '@emotion/styled';
import { Link } from 'react-router-dom';

interface LegalSection {
  id: string;
  title?: string;
  content: string;
  // Optional link to another page on this site, shown after the content.
  link?: { text: string; to: string };
}

interface LegalDocument {
  lastUpdated: string;
  sections: LegalSection[];
}

interface LegalDocumentPageProps {
  title: string;
  source: string;
}

const Card = styled.div`
  background: #fff;
  border-radius: 18px;
  box-shadow: 0 4px 24px rgba(0,0,0,0.07), 0 1.5px 4px rgba(0,0,0,0.04);
  padding: 2.5rem 2rem;
  max-width: 700px;
  margin: 48px auto 0 auto;
  font-family: 'Poppins', -apple-system, system-ui, BlinkMacSystemFont, sans-serif;
  color: #4b4b4b;
`;

const Title = styled.h1`
  font-size: 2.2rem;
  font-weight: 700;
  color: #F6C356;
  margin-bottom: 0.5rem;
  font-family: 'Poppins', sans-serif;
`;

const LastUpdated = styled.p`
  color: #888;
  font-size: 1rem;
  margin-bottom: 2.5rem;
`;

const Section = styled.section`
  margin-bottom: 2.2rem;
`;

const SectionTitle = styled.h2`
  font-size: 1.18rem;
  font-weight: 700;
  color: #F6C356;
  margin-bottom: 0.5rem;
  font-family: 'Poppins', sans-serif;
`;

const SectionContent = styled.div`
  color: #4b4b4b;
  font-size: 1.08rem;
  line-height: 1.7;
  font-family: 'Poppins', sans-serif;
  white-space: pre-line;
`;

const SectionLink = styled(Link)`
  display: inline-block;
  margin-top: 0.5rem;
  color: #F6C356;
  font-weight: 600;
  font-size: 1.08rem;
  font-family: 'Poppins', sans-serif;
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }
`;

const LoadingWrapper = styled.div`
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 60vh;
`;

const ErrorWrapper = styled.div`
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 60vh;
  color: #d32f2f;
  flex-direction: column;
`;

const EmailLink = styled.a`
  color: inherit;
  font-weight: 600;
  text-decoration: underline;
  text-decoration-color: #F6C356;
  text-underline-offset: 2px;
`;

const EMAIL_PATTERN = /([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;

// Turns email addresses in plain legal text into mailto links.
const withEmailLinks = (text: string): React.ReactNode[] =>
  text.split(EMAIL_PATTERN).map((part, i) =>
    i % 2 === 1 ? <EmailLink key={i} href={`mailto:${part}`}>{part}</EmailLink> : part
  );

// Renders a legal document (privacy policy, children's notice, terms) from a JSON
// file in /public. These pages are the single source of truth: the BravoBall app
// links to them instead of keeping its own copy. See PRIVACY_POLICY_SETUP.md.
export const LegalDocumentPage: React.FC<LegalDocumentPageProps> = ({ title, source }) => {
  const [doc, setDoc] = useState<LegalDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
    const fetchDocument = async () => {
      try {
        const response = await fetch(source);
        if (!response.ok) {
          throw new Error(`Failed to fetch ${title}`);
        }
        const data = await response.json();
        setDoc(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'An error occurred');
      } finally {
        setLoading(false);
      }
    };
    fetchDocument();
  }, [source, title]);

  if (loading) {
    return (
      <LoadingWrapper>
        <div style={{ color: '#F6C356', fontSize: 28, fontWeight: 700, fontFamily: 'Poppins, sans-serif' }}>Loading…</div>
      </LoadingWrapper>
    );
  }

  if (error) {
    return (
      <ErrorWrapper>
        <div style={{ fontWeight: 700, fontSize: 20, marginBottom: 8 }}>Error Loading {title}</div>
        <div>{error}</div>
      </ErrorWrapper>
    );
  }

  if (!doc) {
    return null;
  }

  return (
    <Card>
      <Title>{title}</Title>
      <LastUpdated>Last updated: {doc.lastUpdated}</LastUpdated>
      {doc.sections.map((section) => (
        <Section key={section.id}>
          {section.title && <SectionTitle>{section.title}</SectionTitle>}
          <SectionContent>{withEmailLinks(section.content)}</SectionContent>
          {section.link && <SectionLink to={section.link.to}>{section.link.text}</SectionLink>}
        </Section>
      ))}
    </Card>
  );
};

const PrivacyPolicy: React.FC = () => (
  <LegalDocumentPage title="Privacy Policy" source="/privacy-policy.json" />
);

export default PrivacyPolicy;

