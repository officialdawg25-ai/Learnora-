import React from 'react'; import ReactDOM from 'react-dom/client'; import App from './App'; import ConnectionBanner from './components/system/ConnectionBanner'; import './styles.css'; import './portal-refresh.css';
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><ConnectionBanner/><App/></React.StrictMode>);
// Offline app shell for the web build. The Android app ships its files inside the APK and does not need it.
const isNative = Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());
if (import.meta.env.PROD && 'serviceWorker' in navigator && !isNative) window.addEventListener('load', () => { void navigator.serviceWorker.register('/sw.js') });
