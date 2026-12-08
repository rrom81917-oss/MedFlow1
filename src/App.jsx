// App.jsx - composition root only. Everything else lives in app/, providers/, features/, services/, domain/, shared/.
import { Providers } from './app/Providers';
import { AuthGate } from './features/auth';
import { AppShell } from './app/layout/AppShell';
import { IcuShareView } from './features/icu';

export default function MedFlowApp() {
  // Public read-only tele-ICU link (?icu_share=token): no login, no providers.
  const icuShareToken = new URLSearchParams(window.location.search).get('icu_share');
  if (icuShareToken) return <IcuShareView token={icuShareToken} />;
  return (
    <Providers>
      <AuthGate>{({ handleLogout, switchRole }) => <AppShell handleLogout={handleLogout} switchRole={switchRole} />}</AuthGate>
    </Providers>
  );
}
