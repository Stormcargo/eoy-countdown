import { useState } from 'preact/hooks';
import { useTracker } from '../store';
import { fmtShort, isWeekend } from '../dates';
import { SLOTS, SLOT_LABEL } from '../types';
import { EventChips, MealField } from './ui';

/** Scrollable list of days for planning meals ahead. */
export function PlanView({ onOpenDay }: { onOpenDay: (d: string) => void }) {
  const { index, today } = useTracker();
  const [showPast, setShowPast] = useState(false);
  const days = index.days.filter((d) => showPast || d >= today);
  const pastCount = index.days.length - index.days.filter((d) => d >= today).length;

  return (
    <div class="plan">
      <div class="section-head">
        <h2>Meal plan</h2>
        <span class={index.stats.unplannedAhead ? 'pill warn-pill' : 'pill ok-pill'}>
          {index.stats.unplannedAhead ? `${index.stats.unplannedAhead} still to plan` : 'All planned'}
        </span>
      </div>
      {pastCount > 0 && (
        <button class="link small" onClick={() => setShowPast(!showPast)}>
          {showPast ? 'Hide past days' : `Show ${pastCount} past day${pastCount === 1 ? '' : 's'}`}
        </button>
      )}
      <ul class="plan-list">
        {days.map((d) => {
          const dayExcluded = index.isDayExcluded(d);
          return (
            <li key={d} class={`plan-row ${d === today ? 'is-today' : ''} ${d < today ? 'is-past' : ''} ${isWeekend(d) ? 'is-weekend' : ''}`}>
              <div class="plan-date">
                <button class="link strong" onClick={() => onOpenDay(d)}>
                  {fmtShort(d)}
                </button>
                {d === today && <span class="pill today-pill">Today</span>}
              </div>
              <EventChips date={d} />
              {dayExcluded ? (
                <p class="muted small">Day excluded</p>
              ) : (
                <div class="plan-slots">
                  {SLOTS.map((s) =>
                    index.isExcluded(d, s) ? (
                      <div key={s} class="plan-slot excluded">
                        <span class="slot-tag">{SLOT_LABEL[s][0]}</span>
                        <span class="muted small">excluded</span>
                      </div>
                    ) : (
                      <label key={`${d}|${s}`} class={`plan-slot ${index.meal(d, s)?.plan ? '' : 'unplanned'}`}>
                        <span class="slot-tag" title={SLOT_LABEL[s]}>
                          {SLOT_LABEL[s][0]}
                        </span>
                        <MealField date={d} slot={s} field="plan" placeholder={SLOT_LABEL[s]} label={`${SLOT_LABEL[s]} ${fmtShort(d)}`} />
                      </label>
                    ),
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
