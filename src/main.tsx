import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

const Vitrine = lazy(() => import('./vitrine'));
const VitrineObjetos = lazy(() => import('./vitrineObjetos'));
const VitrineMao = lazy(() => import('./vitrineMao'));
const VitrineRetorcido = lazy(() => import('./vitrineRetorcido'));
const showcase = new URLSearchParams(location.search).get('vitrine');
const page = showcase === 'objetos' ? <VitrineObjetos /> : showcase === 'mao' ? <VitrineMao /> : showcase === 'retorcido' ? <VitrineRetorcido /> : showcase !== null ? <Vitrine /> : null;

createRoot(document.getElementById('root')!).render(page ? <Suspense fallback={null}>{page}</Suspense> : <App />);
