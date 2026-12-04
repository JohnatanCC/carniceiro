import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

const Vitrine = lazy(() => import('./vitrine'));
const showcase = new URLSearchParams(location.search).has('vitrine');

createRoot(document.getElementById('root')!).render(showcase ? <Suspense fallback={null}><Vitrine /></Suspense> : <App />);
