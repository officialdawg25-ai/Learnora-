import React from 'react'; import ReactDOM from 'react-dom/client'; import App from './App'; import ConnectionBanner from './components/system/ConnectionBanner'; import './styles.css'; import './portal-refresh.css'; import { recoverFromStaleCode, startUpdateChecks } from './lib/appUpdate'; import { startProblemLog } from './lib/problemLog';
startProblemLog();
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><ConnectionBanner/><App/></React.StrictMode>);
// Offline app shell. The Android app shows the live site (capacitor.config.ts), so it uses the same service
// worker; only a copy running from the files bundled in the APK (origin https://localhost) skips it.
const bundledCopy = /^(https|capacitor):\/\/localhost$/.test(window.location.origin);
if (import.meta.env.PROD && 'serviceWorker' in navigator && !bundledCopy) window.addEventListener('load', () => { void navigator.serviceWorker.register('/sw.js') });
// Pick up new deploys in an app or tab that stays open.
recoverFromStaleCode(); startUpdateChecks();
