import React, { Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import reportWebVitals from './reportWebVitals';

// The one-week tactics quiz test runs full screen, without the site's nav and
// footer, and loads in its own chunk so the landing page stays as it was.
const TacticQuizPage = React.lazy(() => import('./features/tacticQuiz/TacticQuizPage'));
const isTacticQuiz = /^\/tactic-2d-quiz\/?$/.test(window.location.pathname);

const root = ReactDOM.createRoot(
  document.getElementById('root') as HTMLElement
);
root.render(
  <React.StrictMode>
    {isTacticQuiz ? (
      <Suspense fallback={null}>
        <TacticQuizPage />
      </Suspense>
    ) : (
      <App />
    )}
  </React.StrictMode>
);

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
reportWebVitals();
