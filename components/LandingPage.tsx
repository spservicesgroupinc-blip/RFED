import { useState } from 'react';
import { PWAInstallButton } from './PWAInstallPrompt';

export type EntryMode = 'admin' | 'crew' | 'signup';

const WORKFLOW_STEPS = [
  {
    number: '01',
    title: 'Quote every job to the set',
    body: 'Enter building size, wall height, roof pitch, gables, metal surface factor, and waste. The app figures exact board feet, open-cell and closed-cell sets, stroke counts, and supplies while showing your profit before you send the PDF.',
    detail: 'Exact numbers with zero difference between your screen and the customer PDF.',
  },
  {
    number: '02',
    title: 'Hold shop stock the moment a job sells',
    body: 'Turning an approved quote into a work order automatically sets aside the planned foam sets and job supplies from your shop inventory—so two jobs never count on the same drums.',
    detail: 'Tracks open-cell, closed-cell, and job supplies in real time.',
  },
  {
    number: '03',
    title: 'Keep your crew connected without showing prices',
    body: 'Each crew member signs in on their own phone to see only their assigned jobs: address, target thickness, equipment, and site notes—never your pricing or profit. When the spray is done, they enter actual sets used and hours right on site.',
    detail: 'Add or remove crew access for any worker anytime.',
  },
  {
    number: '04',
    title: 'Update stock and send the invoice fast',
    body: 'The second your crew marks a job finished, the app checks actual foam sprayed against what was quoted. Leftover sets go back into stock, extra foam used comes off automatically, and your final invoice is ready before the truck leaves.',
    detail: 'No spreadsheets and no guessing what is left at the shop.',
  },
] as const;

const INVENTORY_STAGES = [
  {
    stage: 'Step 1 · Job sold',
    heading: 'Foam sets held automatically',
    copy: 'Confirming a work order sets aside the planned open-cell sets, closed-cell sets, and job supplies from your available shop inventory right away.',
  },
  {
    stage: 'Step 2 · Job finished',
    heading: 'Crew enters what they sprayed',
    copy: 'Your crew logs actual sets sprayed, supplies used, and job hours from the rig without ever seeing your prices or profit margins.',
  },
  {
    stage: 'Step 3 · Auto-updated',
    heading: 'Stock and profit adjust on their own',
    copy: 'Used less foam than quoted? Leftover sets go right back into shop stock. Used more? The extra comes off inventory and updates your real job profit automatically.',
  },
] as const;

export function LandingPage({ onEnterApp }: { onEnterApp: (mode: EntryMode) => void }) {
  const [previewFailed, setPreviewFailed] = useState(false);

  function enter(mode: EntryMode) {
    try {
      localStorage.setItem('foamProTrialAccess', 'true');
    } catch {
      // Ignore storage quota restrictions
    }
    onEnterApp(mode);
  }

  return (
    <div className="min-h-[100dvh] bg-[#f4f0e9] text-[#141211] flex flex-col">
      {/* Top Bar: strict 3-zone contract — Brand mark, clean single-line nav links, 1 primary action */}
      <header className="bg-[#111113] text-white border-b border-white/10 pt-[env(safe-area-inset-top)]">
        <div className="w-full max-w-[82.5rem] mx-auto px-4 sm:px-6 lg:px-10 min-h-[76px] flex items-center justify-between gap-6 lg:gap-8">
          <a
            href="#top"
            className="inline-flex items-center shrink-0 focus-visible:outline-[#D4AF37]"
            aria-label="RFE Foam Pro App home"
          >
            <img
              src="/assets/rfe-logo.png"
              width={316}
              height={101}
              alt="RFE Foam Equipment"
              className="h-9 sm:h-10 w-auto block"
              referrerPolicy="no-referrer"
            />
          </a>

          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-6 lg:gap-8 text-sm font-semibold text-[#dfd9d0]"
          >
            <a
              href="#inventory"
              className="inline-flex items-center hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-[#D4AF37]"
            >
              Inventory
            </a>
            <a
              href="#how-it-works"
              className="inline-flex items-center hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-[#D4AF37]"
            >
              How it works
            </a>
            <a
              href="https://www.rfefoamequipment.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-[#D4AF37]"
            >
              Equipment
            </a>
            <a
              href="tel:2604149691"
              className="inline-flex items-center text-[#D4AF37] hover:text-white transition-colors tabular-nums whitespace-nowrap shrink-0 focus-visible:outline-[#D4AF37]"
            >
              260-414-9691
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => enter('admin')}
              className="min-h-[48px] px-5 rounded-[10px] bg-[#E60012] hover:bg-[#b4161e] active:scale-[0.98] text-white text-sm font-bold transition-all whitespace-nowrap shrink-0 focus-visible:outline-[#D4AF37]"
            >
              Admin sign in
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero: Mobile App Linked to Your Spray Rig */}
        <section className="w-full max-w-[82.5rem] mx-auto px-4 sm:px-6 lg:px-10 pt-10 pb-14 sm:pt-14 sm:pb-20 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm font-semibold text-[#a81a20]">
                <span>RFE Foam Pro App</span>
                <span aria-hidden="true" className="text-[#92897f]">
                  ·
                </span>
                <span className="text-[#615a53]">Mobile app linked to your spray rig</span>
              </div>

              <h1 className="text-[clamp(2.25rem,4.1vw,3.65rem)] leading-[1.08] tracking-[-0.035em] font-bold text-[#141211] [text-wrap:balance]">
                The mobile app linked to your spray rig. Inventory that updates itself.
              </h1>

              <p className="text-base sm:text-[1.125rem] leading-[1.6] text-[#514b45] max-w-[54ch]">
                Quote open-cell and closed-cell jobs from your phone, hold shop drums the moment a
                job sells, and let your crew enter actual sets sprayed from the rig—so your
                inventory and job profit update automatically as soon as the job is done.
              </p>

              <div className="pt-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <button
                  type="button"
                  onClick={() => enter('signup')}
                  className="min-h-[52px] px-7 rounded-[10px] bg-[#E60012] hover:bg-[#b4161e] active:scale-[0.98] text-white text-base font-bold transition-all whitespace-nowrap shrink-0"
                >
                  Create company account
                </button>
                <button
                  type="button"
                  onClick={() => enter('crew')}
                  className="min-h-[52px] px-6 rounded-[10px] border border-[#817970] bg-transparent hover:bg-[#ebe4d9] active:scale-[0.98] text-[#141211] text-base font-bold transition-all whitespace-nowrap shrink-0"
                >
                  Crew sign in
                </button>
              </div>

              <div className="pt-4 border-t border-[#dfd9d0] flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-[#615a53]">
                <span>Already have an account?</span>
                <button
                  type="button"
                  onClick={() => enter('admin')}
                  className="inline-flex items-center font-bold text-[#a81a20] underline underline-offset-4 hover:text-[#141211] transition-colors whitespace-nowrap"
                >
                  Sign in as admin
                </button>
                <PWAInstallButton
                  variant="footer-link"
                  className="underline underline-offset-4"
                />
              </div>
            </div>

            <div className="lg:col-span-6">
              <figure className="space-y-3">
                <div className="rounded-[16px] overflow-hidden border border-[#141211]/12 bg-[#111113] shadow-[0_24px_48px_-20px_rgba(20,18,17,0.24)]">
                  {previewFailed ? (
                    <div className="aspect-[1187/757] flex flex-col items-center justify-center p-8 text-center text-[#dfd9d0]">
                      <p className="text-lg font-bold text-white">RFE Foam Pro App</p>
                      <p className="text-sm text-[#b7aea2] mt-1">
                        Live job-site estimates linked straight to your shop inventory.
                      </p>
                    </div>
                  ) : (
                    <img
                      src="/assets/aistudio/Screenshot_2026-12-18_052045_c1f2d8a4.png"
                      width={1187}
                      height={757}
                      alt="RFE Foam Pro App measurements screen showing building dimensions, roof pitch, closed-cell and open-cell set counts, and live job cost and profit"
                      fetchPriority="high"
                      referrerPolicy="no-referrer"
                      onError={() => setPreviewFailed(true)}
                      className="w-full h-auto block"
                    />
                  )}
                </div>
                <figcaption className="flex flex-wrap items-center justify-between gap-2 text-sm text-[#615a53] px-1">
                  <span>Live job-site estimates from your phone</span>
                  <span className="tabular-nums text-[#514b45]">
                    Linked to shop stock &amp; crew closeout
                  </span>
                </figcaption>
              </figure>
            </div>
          </div>
        </section>

        {/* Flagship Feature Spotlight: Automatic Inventory Tracking */}
        <section
          id="inventory"
          aria-labelledby="inventory-heading"
          className="bg-[#111113] text-white"
        >
          <div className="w-full max-w-[82.5rem] mx-auto px-4 sm:px-6 lg:px-10 py-14 sm:py-20 lg:py-24">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-end pb-10 lg:pb-12 border-b border-white/12">
              <div className="lg:col-span-7 space-y-3">
                <p className="text-sm font-semibold text-[#D4AF37]">
                  Automatic inventory tracking
                </p>
                <h2
                  id="inventory-heading"
                  className="text-[clamp(1.75rem,3vw,2.6rem)] leading-[1.12] tracking-[-0.03em] font-bold text-white [text-wrap:balance]"
                >
                  Never show up short on foam the morning of a job.
                </h2>
              </div>
              <p className="lg:col-span-5 text-base leading-[1.6] text-[#cfc7bc]">
                Too many spray foam contractors lose money between what they quoted and what
                actually came out of the drums. RFE Foam Pro App keeps your phone, shop stock, and
                spray rig on the same live count.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 lg:gap-10 pt-10 lg:pt-12">
              {INVENTORY_STAGES.map((pillar) => (
                <div key={pillar.stage} className="space-y-3">
                  <p className="text-sm font-semibold text-[#D4AF37] tabular-nums">
                    {pillar.stage}
                  </p>
                  <h3 className="text-xl leading-[1.2] tracking-[-0.02em] font-bold text-white">
                    {pillar.heading}
                  </h3>
                  <p className="text-base leading-[1.6] text-[#cfc7bc]">{pillar.copy}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Full Mobile-to-Rig Workflow: Numbered 2x2 grid with hairline dividers */}
        <section
          id="how-it-works"
          aria-labelledby="workflow-heading"
          className="border-t border-[#dfd9d0] bg-[#ebe4d9]/60"
        >
          <div className="w-full max-w-[82.5rem] mx-auto px-4 sm:px-6 lg:px-10 py-14 sm:py-20 lg:py-24">
            <div className="max-w-2xl space-y-3 mb-12 lg:mb-16">
              <p className="text-sm font-semibold text-[#a81a20]">How it works</p>
              <h2
                id="workflow-heading"
                className="text-[clamp(1.75rem,3vw,2.6rem)] leading-[1.12] tracking-[-0.03em] font-bold text-[#141211] [text-wrap:balance]"
              >
                One app from the first walkthrough to updated shop stock.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 border-t border-[#cfc6b8]">
              {WORKFLOW_STEPS.map((item, idx) => (
                <article
                  key={item.number}
                  className={`py-8 sm:py-10 border-b border-[#cfc6b8] ${
                    idx % 2 === 0 ? 'md:pr-10 lg:pr-14' : 'md:pl-10 lg:pl-14 md:border-l'
                  }`}
                >
                  <div className="flex items-baseline gap-4 mb-3">
                    <span className="text-sm font-bold text-[#a81a20] tabular-nums">
                      {item.number}
                    </span>
                    <h3 className="text-xl sm:text-[1.35rem] leading-[1.2] tracking-[-0.02em] font-bold text-[#141211]">
                      {item.title}
                    </h3>
                  </div>
                  <p className="text-base leading-[1.6] text-[#514b45] pl-8">{item.body}</p>
                  <p className="text-sm font-semibold text-[#615a53] mt-4 pl-8">{item.detail}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Closing Conversion Band */}
        <section
          aria-labelledby="cta-heading"
          className="w-full max-w-[82.5rem] mx-auto px-4 sm:px-6 lg:px-10 py-14 sm:py-20"
        >
          <div className="bg-white rounded-[16px] border border-[#dfd9d0] p-6 sm:p-10 lg:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
            <div className="max-w-xl space-y-3">
              <h2
                id="cta-heading"
                className="text-[clamp(1.65rem,2.8vw,2.25rem)] leading-[1.15] tracking-[-0.03em] font-bold text-[#141211] [text-wrap:balance]"
              >
                Link your phone, shop stock, and spray rig in minutes.
              </h2>
              <p className="text-base leading-[1.6] text-[#514b45]">
                Enter your foam yields, drum costs, and current stock once—then let every finished
                job keep your inventory and profit up to date automatically. Need help with rigs or
                setup? Call the RFE shop at{' '}
                <a
                  href="tel:2604149691"
                  className="font-bold text-[#141211] underline underline-offset-4 hover:text-[#a81a20] tabular-nums"
                >
                  260-414-9691
                </a>
                .
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => enter('signup')}
                className="min-h-[52px] px-7 rounded-[10px] bg-[#E60012] hover:bg-[#b4161e] active:scale-[0.98] text-white text-base font-bold transition-all whitespace-nowrap shrink-0"
              >
                Create company account
              </button>
              <button
                type="button"
                onClick={() => enter('admin')}
                className="min-h-[52px] px-6 rounded-[10px] border border-[#817970] bg-transparent hover:bg-[#ebe4d9] active:scale-[0.98] text-[#141211] text-base font-bold transition-all whitespace-nowrap shrink-0"
              >
                Admin sign in
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#dfd9d0] bg-[#ebe4d9]/50 pb-[env(safe-area-inset-bottom)]">
        <div className="w-full max-w-[82.5rem] mx-auto px-4 sm:px-6 lg:px-10 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-sm text-[#615a53]">
          <p className="font-semibold text-[#141211]">
            RFE Foam Pro App · Built by RFE Foam Equipment
          </p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <a
              href="https://www.rfefoamequipment.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center hover:text-[#141211] underline-offset-4 hover:underline"
            >
              RFE Equipment Store
            </a>
            <a
              href="tel:2604149691"
              className="inline-flex items-center hover:text-[#141211] tabular-nums"
            >
              260-414-9691
            </a>
            <button
              type="button"
              onClick={() => enter('crew')}
              className="inline-flex items-center font-semibold text-[#141211] hover:text-[#a81a20]"
            >
              Crew sign in
            </button>
            <PWAInstallButton variant="footer-link" />
          </div>
        </div>
      </footer>
    </div>
  );
}
