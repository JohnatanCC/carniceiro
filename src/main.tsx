import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { loadTextures } from './render/textures';
import { SON_KINDS, type SonKind } from './sim/sonhadores';

const Vitrine = lazy(() => import('./vitrine'));
const VitrineObjetos = lazy(() => import('./vitrineObjetos'));
const VitrineMao = lazy(() => import('./vitrineMao'));
const VitrineRetorcido = lazy(() => import('./vitrineRetorcido'));
const VitrineZelador = lazy(() => import('./vitrineZelador'));
const VitrineTexturas = lazy(() => import('./vitrineTexturas'));
const VitrineSonhador = lazy(() => import('./vitrineSonhador'));
const showcase = new URLSearchParams(location.search).get('vitrine');
const page = showcase === 'objetos' ? <VitrineObjetos /> : showcase === 'mao' ? <VitrineMao /> : showcase === 'retorcido' ? <VitrineRetorcido /> : showcase === 'zelador' ? <VitrineZelador /> : showcase === 'texturas' ? <VitrineTexturas /> : SON_KINDS.includes(showcase as SonKind) ? <VitrineSonhador quem={showcase as SonKind} /> : showcase !== null ? <Vitrine /> : null;

// the texture PNGs load once, before anything that draws the school
const root = createRoot(document.getElementById('root')!);
root.render(<div className="ps2-screen"><p className="ps2-note">CARREGANDO…</p></div>);
loadTextures().then(
  () => root.render(page ? <Suspense fallback={null}>{page}</Suspense> : <App />),
  (e: Error) => root.render(<div className="ps2-screen"><p className="ps2-note">{e.message}</p></div>),
);
