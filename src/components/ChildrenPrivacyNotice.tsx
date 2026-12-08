import React from 'react';
import { LegalDocumentPage } from './PrivacyPolicy';

// Children's privacy notice linked from the COPPA parental consent email.
// The backend's /parental-consent/privacy page is a fallback copy of this text.
const ChildrenPrivacyNotice: React.FC = () => (
  <LegalDocumentPage title="Children's Privacy Notice" source="/children-privacy-notice.json" />
);

export default ChildrenPrivacyNotice;
