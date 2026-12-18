import { useState } from 'react';

export type EntryMode = 'admin' | 'crew' | 'signup';

const WORKFLOW_STEPS = [
  {
    number: '01',
    title: 'Quote to the set and lock in your material plan',
    body: 'Enter building dimensions, wall height, roof pitch, gables, metal corrugation factor, and waste. Foam Pro calculates exact open-cell and closed-cell board feet, chemical sets, stroke counts, and prep supplies while showing your real margin before the PDF goes out.',
    detail: 'Exact chemical math with zero drift between the estimate screen and customer PDF.',
  },
  {
    number: '02',
    title: 'Reserve warehouse stock the moment a job sells',
    body: 'Turning an accepted quote into a work order automatically commits the planned chemical sets and job supplies out of warehouse inventory—so you never double-book drums across two rigs or show up short on pour day.',
    detail: 'Atomic stock commitment protects open-cell, closed-cell, and supply counts.',
  },
  {
    number: '03',
    title: 'Link the office directly to the spray rig',
    body: 'Crew members sign in to their own account and see only assigned work orders: site address, target thicknesses, assigned equipment, and job notes—never your pricing or profit. As they finish the pour, they log actual sets sprayed and hours right from the rig.',
    detail: 'Individual crew access that can be assigned or revoked per worker.',
  },
  {
    number: '04',
    title: 'Automatic reconciliation the second the job completes',
    body: 'When the crew marks the job complete, Foam Pro automatically reconciles actual chemical usage against what was reserved. Unused sets return to warehouse stock, overruns deduct cleanly, your material ledger records the pour, and the final invoice is ready with true job profit.',
    detail: 'No manual spreadsheet adjustments—warehouse stock and P&L stay accurate automatically.',
  },
] as const;

const RECONCILIATION_STAGES = [
  {
    stage: 'Step 1 · Sold work order',
    heading: 'Planned sets committed automatically',
    copy: 'Confirming a work order deducts estimated open-cell sets, closed-cell sets, and job supplies from available warehouse stock immediately.',
  },
  {
    stage: 'Step 2 · Rig closeout',
    heading: 'Actual spray usage logged on site',
    copy: 'Your rig crew records actual sets sprayed, supplies consumed, and field hours directly against the work order without ever seeing office pricing.',
  },
  {
    stage: 'Step 3 · Auto reconciliation',
    heading: 'Stock and profit balanced on completion',
    copy: 'Sprayed less than quoted? The difference goes straight back into warehouse inventory. Sprayed more? Overruns adjust stock and real job profit automatically.',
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
            aria-label="RFE Foam Pro home"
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
              href="#reconciliation"
              className="inline-flex items-center hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-[#D4AF37]"
            >
              Auto reconciliation
            </a>
            <a
              href="#workflow"
              className="inline-flex items-center hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-[#D4AF37]"
            >
              Office to rig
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
        {/* Hero: Office-to-Rig Inventory & Automatic Reconciliation */}
        <section className="w-full max-w-[82.5rem] mx-auto px-4 sm:px-6 lg:px-10 pt-10 pb-14 sm:pt-14 sm:pb-20 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm font-semibold text-[#a81a20]">
                <span>RFE Foam Pro</span>
                <span aria-hidden="true" className="text-[#92897f]">
                  ·
                </span>
                <span className="text-[#615a53]">Office software linked to your spray rig</span>
              </div>

              <h1 className="text-[clamp(2.25rem,4.1vw,3.65rem)] leading-[1.08] tracking-[-0.035em] font-bold text-[#141211] [text-wrap:balance]">
                Office software linked to your rig. Inventory that reconciles itself.
              </h1>

              <p className="text-base sm:text-[1.125rem] leading-[1.6] text-[#514b45] max-w-[54ch]">
                Quote open-cell and closed-cell sets in the office, reserve warehouse drums the
                moment a job sells, and let your crew log actual sets sprayed from the rig—so
                warehouse inventory and true job profit reconcile automatically the second the job is
                complete.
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

              <div className="pt-4 border-t border-[#dfd9d0] flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[#615a53]">
                <span>Already have a workspace?</span>
                <button
                  type="button"
                  onClick={() => enter('admin')}
                  className="inline-flex items-center font-bold text-[#a81a20] underline underline-offset-4 hover:text-[#141211] transition-colors whitespace-nowrap"
                >
                  Sign in as administrator
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <figure className="space-y-3">
                <div className="rounded-[16px] overflow-hidden border border-[#141211]/12 bg-[#111113] shadow-[0_24px_48px_-20px_rgba(20,18,17,0.24)]">
                  {previewFailed ? (
                    <div className="aspect-[1187/757] flex flex-col items-center justify-center p-8 text-center text-[#dfd9d0]">
                      <p className="text-lg font-bold text-white">RFE Foam Pro Estimating Workspace</p>
                      <p className="text-sm text-[#b7aea2] mt-1">
                        Live board-foot math, set counts, and automatic warehouse stock linkage.
                      </p>
                    </div>
                  ) : (
                    <img
                      src="/assets/aistudio/Screenshot_2026-12-18_052045_c1f2d8a4.png"
                      width={1187}
                      height={757}
                      alt="RFE Foam Pro measurements screen showing building dimensions, roof pitch, closed-cell and open-cell set counts, and live internal cost and profit calculation"
                      fetchPriority="high"
                      referrerPolicy="no-referrer"
                      onError={() => setPreviewFailed(true)}
                      className="w-full h-auto block"
                    />
                  )}
                </div>
                <figcaption className="flex flex-wrap items-center justify-between gap-2 text-sm text-[#615a53] px-1">
                  <span>Live set math in the office</span>
                  <span className="tabular-nums text-[#514b45]">
                    Linked to warehouse stock &amp; rig closeout
                  </span>
                </figcaption>
              </figure>
            </div>
          </div>
        </section>

        {/* Flagship Feature Spotlight: Automatic Post-Job Inventory Reconciliation */}
        <section
          id="reconciliation"
          aria-labelledby="reconciliation-heading"
          className="bg-[#111113] text-white"
        >
          <div className="w-full max-w-[82.5rem] mx-auto px-4 sm:px-6 lg:px-10 py-14 sm:py-20 lg:py-24">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-end pb-10 lg:pb-12 border-b border-white/12">
              <div className="lg:col-span-7 space-y-3">
                <p className="text-sm font-semibold text-[#D4AF37]">
                  Automatic inventory tracking &amp; reconciliation
                </p>
                <h2
                  id="reconciliation-heading"
                  className="text-[clamp(1.75rem,3vw,2.6rem)] leading-[1.12] tracking-[-0.03em] font-bold text-white [text-wrap:balance]"
                >
                  Never find out you are short on chemical sets the morning of a pour.
                </h2>
              </div>
              <p className="lg:col-span-5 text-base leading-[1.6] text-[#cfc7bc]">
                Most spray foam companies lose thousands every season in the gap between estimated
                board feet and what actually came out of the drums. Foam Pro links your office
                schedule, warehouse inventory, and rig machine output into one live count.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 lg:gap-10 pt-10 lg:pt-12">
              {RECONCILIATION_STAGES.map((pillar) => (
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

        {/* Full Office-to-Rig Workflow: Numbered editorial 2x2 grid with hairline dividers */}
        <section
          id="workflow"
          aria-labelledby="workflow-heading"
          className="border-t border-[#dfd9d0] bg-[#ebe4d9]/60"
        >
          <div className="w-full max-w-[82.5rem] mx-auto px-4 sm:px-6 lg:px-10 py-14 sm:py-20 lg:py-24">
            <div className="max-w-2xl space-y-3 mb-12 lg:mb-16">
              <p className="text-sm font-semibold text-[#a81a20]">Office to rig, automatically</p>
              <h2
                id="workflow-heading"
                className="text-[clamp(1.75rem,3vw,2.6rem)] leading-[1.12] tracking-[-0.03em] font-bold text-[#141211] [text-wrap:balance]"
              >
                One connected chain from job-site measurement to reconciled warehouse stock.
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
                Connect your office, warehouse, and spray rig in minutes.
              </h2>
              <p className="text-base leading-[1.6] text-[#514b45]">
                Enter your foam yields, drum costs, and current stock once—then let every completed
                job keep your inventory and profit numbers accurate automatically. Need help with
                rigs or setup? Call the RFE shop at{' '}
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
            RFE Foam Pro · Built by RFE Foam Equipment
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
          </div>
        </div>
      </footer>
    </div>
  );
}
