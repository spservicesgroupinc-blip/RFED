import { ArrowRight, Calculator, HardHat, ReceiptText } from 'lucide-react';
import { ShopHeader } from './Brand';

export type EntryMode = 'admin' | 'crew' | 'signup';

const tasks = [
  { icon: Calculator, title: 'Estimate materials', detail: 'Use building dimensions, foam thickness and waste to work out how many sets you’ll need.' },
  { icon: HardHat, title: 'Share work orders', detail: 'Give the crew the job address and scope of work. Record hours and material use on site.' },
  { icon: ReceiptText, title: 'Invoice the job', detail: 'Review the completed work, prepare the invoice and track payment.' },
];

export function LandingPage({ onEnterApp }: { onEnterApp: (mode: EntryMode) => void }) {
  function enter(mode: EntryMode) {
    localStorage.setItem('foamProTrialAccess', 'true');
    onEnterApp(mode);
  }

  return (
    <>
      <ShopHeader />
      <main>
        <section className="site-width app-hero" aria-labelledby="hero-title">
          <div>
            <p className="app-kicker">RFE Foam Pro</p>
            <h1 id="hero-title">Plan your next spray foam job.</h1>
            <p className="app-intro">Build an estimate, send the work order to your crew and track material costs through the final invoice.</p>
            <div className="entry-actions">
              <button className="primary" onClick={() => enter('admin')}>Admin sign in <ArrowRight size={18} /></button>
              <button className="secondary" onClick={() => enter('crew')}>Crew sign in <HardHat size={19} /></button>
            </div>
            <div className="entry-signup">
              New to Foam Pro? <button onClick={() => enter('signup')}>Create a company account</button>
            </div>
          </div>
          <img
            className="app-preview"
            width={1187}
            height={757}
            src="/assets/aistudio/Screenshot_2026-12-18_052045_c1f2d8a4.png"
            alt="RFE Foam Pro measurements and live estimate screen"
            fetchPriority="high"
          />
        </section>
        <section className="task-strip" aria-label="Working with Foam Pro">
          <div className="site-width">
            {tasks.map(({ icon: Icon, title, detail }) => (
              <article key={title}>
                <Icon size={25} aria-hidden="true" />
                <h2>{title}</h2>
                <p>{detail}</p>
              </article>
            ))}
          </div>
        </section>
      </main>
    </>
  );
}
