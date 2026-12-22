# RFE Mobile Dashboard Redesign

This brief defines a phone-first redesign of the main dashboard. The dashboard should answer two questions quickly: how much open-cell and closed-cell foam remains, and what jobs are active now. The interface should feel polished and professional without surrounding every item with a card.

## Current findings

- The current dashboard has Jobs, Stock, and Financials tabs. Its header, large estimate button, alert strip, and controls take up much of a phone screen.
- Job rows have a delete affordance beside them. The supplied screenshots show the floating control overlapping search and the active-job filter label clipped.
- Foam inventory currently shows on-hand, draft demand, and net-after-draft numbers in a dense line.
- The attached developer checklist suggests white cards throughout. That conflicts with the requested move away from block design, so it is reference material rather than a design requirement.

## Direction

- Put current warehouse on-hand quantities for open-cell and closed-cell first, using large, clear values and concise labels. Draft estimate demand stays separate because it has not yet been deducted.
- Put current jobs immediately below, with customer, job value, status, and the most useful foam/date detail easy to scan.
- Keep the RFE identity. Use a restrained type-led layout, clear spacing, subtle separators, and compact status cues instead of stacked bordered panels.
- Fix the clipped filter and floating-control overlap. Remove the destructive delete icon from the job row; keep deletion in a deliberate job action.
- Adapt the phone-first layout to desktop without changing dashboard behavior or hiding useful job details.

## Sketch

```text
Dashboard                         + Estimate

FOAM REMAINING
Open cell                                  14.0 sets
Closed cell                                 8.5 sets
Draft estimates: 1.2 OC · 0.7 CC

CURRENT JOBS · 6 active                    See all
Ben Dover                                  $10,000
Ready for review · 1.6 OC · Dec 18         ›
Test Three                                  $4,925
Work order · 0.2 OC · Dec 19                ›
```

This is a hierarchy sketch, not a final visual design. The large numbers show the main answer; draft demand is secondary, so the app does not imply it was already deducted from warehouse stock.

## Scope

Main dashboard only. Estimate creation, stock-management pages, crew workflows, and other screens are out of scope. Dashboard links can still open those existing areas.

## Decisions

- Phone is the primary design target; desktop adapts from it.
- The dashboard prioritizes remaining open-cell and closed-cell foam, then current jobs.
- Visual direction is professional and restrained, with less boxing and less scrolling.
- The supplied bug list informs issues to fix; its card-heavy visual prescription is not adopted.

- Headline foam quantity means current warehouse on-hand; draft-estimate demand appears separately.

## Completed

- Dashboard changes were linted and production-built, then pushed to main in commit 65c9e77.



