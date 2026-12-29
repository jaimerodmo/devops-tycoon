import { useEffect, useState } from 'react';
import { WORLD_EVENTS_BY_ID } from '../data/index.ts';
import type {
  ActiveWorldEvent,
  GameState,
  WorldEventHistoryEntry,
} from '../engine/index.ts';
import { NewsEngravingSvg } from './NewsEngravingSvg.tsx';
import {
  formatMarketMultiplier,
  getNewsSectionKicker,
  getNewspaperSecondColumnCopy,
  getWorldEventCategory,
} from './worldNewsHelpers.ts';
import './worldNewsModal.css';

interface WorldNewsModalProps {
  readonly gameState: GameState;
  readonly onClose: () => void;
}

function historyEntryToDisplayEvent(
  entry: WorldEventHistoryEntry,
): Pick<
  ActiveWorldEvent,
  | 'id'
  | 'headline'
  | 'subheadline'
  | 'illustrationKey'
  | 'electricityMultiplier'
  | 'hardwarePriceMultiplier'
  | 'trafficMultiplier'
  | 'totalTicks'
> {
  const fallbackDef = WORLD_EVENTS_BY_ID[entry.id];
  return {
    id: entry.id,
    headline: entry.headline || fallbackDef?.headline || 'Edición de archivo',
    subheadline:
      entry.subheadline ||
      fallbackDef?.subheadline ||
      'Crónica recuperada de la hemeroteca técnica.',
    illustrationKey:
      entry.illustrationKey ||
      fallbackDef?.illustrationKey ||
      'quiet_datacenter',
    electricityMultiplier: entry.electricityMultiplier,
    hardwarePriceMultiplier: entry.hardwarePriceMultiplier,
    trafficMultiplier: entry.trafficMultiplier ?? fallbackDef?.trafficMultiplier,
    totalTicks: entry.totalTicks,
  };
}

export function WorldNewsModal({ gameState, onClose }: WorldNewsModalProps) {
  const {
    activeWorldEvent,
    upcomingWorldEvent,
    worldEventHistory,
    tick,
    currentEra,
  } = gameState;
  const [selectedArchiveOffset, setSelectedArchiveOffset] = useState<
    number | null
  >(null);

  // Newest-first interactive archive up to 10 past editions
  const archiveEntries = [...worldEventHistory]
    .slice(-10)
    .reverse()
    .map((entry, idx) => ({
      entry,
      editionNumber: Math.max(1, worldEventHistory.length - idx),
    }));

  const selectedArchived =
    selectedArchiveOffset !== null
      ? archiveEntries[selectedArchiveOffset] ?? null
      : null;
  const isViewingArchive = selectedArchived !== null;

  const displayedEvent = selectedArchived
    ? historyEntryToDisplayEvent(selectedArchived.entry)
    : activeWorldEvent;

  const category = getWorldEventCategory(displayedEvent);
  const sectionKicker = getNewsSectionKicker(category);
  const elec = formatMarketMultiplier(displayedEvent.electricityMultiplier);
  const hw = formatMarketMultiplier(displayedEvent.hardwarePriceMultiplier);
  const trafficMult = displayedEvent.trafficMultiplier ?? 1.0;
  const trafficDeltaPct = Math.round((trafficMult - 1) * 100);
  const hasTrafficModifier = trafficDeltaPct !== 0;

  const currentEditionNumber = worldEventHistory.length + 1;
  const displayedEditionNumber = selectedArchived
    ? selectedArchived.editionNumber
    : currentEditionNumber;
  const secondColumnCopy = getNewspaperSecondColumnCopy(displayedEvent);

  const remainingPct = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        (activeWorldEvent.remainingTicks /
          Math.max(1, activeWorldEvent.totalTicks)) *
          100,
      ),
    ),
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (selectedArchiveOffset !== null) {
          setSelectedArchiveOffset(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose, selectedArchiveOffset]);

  return (
    <div
      className="news-modal-backdrop"
      role="presentation"
      onClick={onClose}
    >
      <div
        className="news-outer-frame"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="news-frame-bar" aria-hidden="true">
          <span className="news-frame-title">PRENSA · EDICIÓN IMPRESA</span>
          <span className="news-frame-leds">
            <span className="news-frame-led" />
            <span className="news-frame-led news-frame-led-ok" />
          </span>
        </div>
        <article
          id="world-news-modal"
          className="news-paper"
          role="dialog"
          aria-modal="true"
          aria-labelledby="news-paper-headline"
        >
        {/* Top Masthead & Close Stamp */}
        <header className="news-masthead">
          <div className="news-masthead-top">
            <span className="news-masthead-motto">
              PRENSA TÉCNICA &amp; MERCADO
            </span>
            <button
              type="button"
              className="news-close-btn"
              aria-label="Cerrar periódico"
              onClick={onClose}
            >
              ✕
            </button>
          </div>

          <h1 className="news-masthead-title">EL DIARIO DEL SILICIO</h1>

          <div className="news-edition-bar">
            <span>
              {isViewingArchive
                ? `ARCHIVO · EDICIÓN Nº ${displayedEditionNumber}`
                : `EDICIÓN Nº ${displayedEditionNumber}`}
            </span>
            <span>
              {selectedArchived
                ? `TICKS ${String(selectedArchived.entry.startedAtTick).padStart(4, '0')}–${String(selectedArchived.entry.endedAtTick).padStart(4, '0')}`
                : `ERA ${currentEra} · TICK ${String(tick).padStart(4, '0')}`}
            </span>
            <span>2 BITS</span>
          </div>
        </header>

        <div className="news-scroll-body">
          {/* Archive Banner when reading a past edition */}
          {isViewingArchive ? (
            <div className="news-archive-banner">
              <span className="news-archive-stamp">
                ARCHIVO · EDICIÓN Nº {displayedEditionNumber}
              </span>
              <button
                type="button"
                className="news-back-today-btn"
                onClick={() => setSelectedArchiveOffset(null)}
              >
                ← Volver a Hoy
              </button>
            </div>
          ) : null}

          {/* Section Kicker */}
          <div className="news-kicker-row">
            <span className="news-kicker-stamp">{sectionKicker}</span>
            <span className="news-kicker-ticks">
              {selectedArchived
                ? `Duración ${selectedArchived.entry.totalTicks}t`
                : `Restan ${activeWorldEvent.remainingTicks}t`}
            </span>
          </div>

          {/* Main Serif Headline */}
          <h2 id="news-paper-headline" className="news-headline">
            {displayedEvent.headline}
          </h2>

          {/* Monochrome Engraving Illustration */}
          <NewsEngravingSvg illustrationKey={displayedEvent.illustrationKey} />

          {/* Two-Column Printed Newspaper Article Body */}
          <div className="news-columns">
            <p className="news-lead-para">{displayedEvent.subheadline}</p>
            <p className="news-body-para">{secondColumnCopy}</p>
          </div>

          {/* Market Impact Section */}
          <section
            className="news-impact-section"
            aria-label="Impacto activo en el mercado"
          >
            <div className="news-impact-heading">
              <span>
                {isViewingArchive
                  ? 'IMPACTO REGISTRADO EN ARCHIVO'
                  : 'IMPACTO EN EL MERCADO'}
              </span>
              <span className="news-impact-remaining">
                {selectedArchived
                  ? `Edición cerrada (${selectedArchived.entry.totalTicks}t)`
                  : `${activeWorldEvent.remainingTicks} / ${activeWorldEvent.totalTicks} ticks restantes`}
              </span>
            </div>

            <div
              className={`news-impact-grid ${hasTrafficModifier ? 'news-impact-grid-three' : ''}`}
            >
              <div className={`news-impact-card news-impact-card-${elec.tone}`}>
                <span className="news-impact-label">⚡ Coste Eléctrico</span>
                <strong className="news-impact-value">
                  {elec.multiplierText} ({elec.percentText})
                </strong>
                <span className="news-impact-tag">
                  {elec.tone === 'good'
                    ? 'Tarifa favorable'
                    : elec.tone === 'bad'
                      ? 'Sobrecoste activo'
                      : 'Tarifa estándar'}
                </span>
              </div>

              <div className={`news-impact-card news-impact-card-${hw.tone}`}>
                <span className="news-impact-label">🛒 Precio Hardware</span>
                <strong className="news-impact-value">
                  {hw.multiplierText} ({hw.percentText})
                </strong>
                <span className="news-impact-tag">
                  {hw.tone === 'good'
                    ? 'Oferta en tienda'
                    : hw.tone === 'bad'
                      ? 'Escasez en tienda'
                      : 'Catálogo estándar'}
                </span>
              </div>

              {hasTrafficModifier ? (
                <div className="news-impact-card news-impact-card-surge">
                  <span className="news-impact-label">📈 Tráfico Web</span>
                  <strong className="news-impact-value">
                    x{trafficMult.toFixed(2)} (
                    {trafficDeltaPct > 0
                      ? `+${trafficDeltaPct}%`
                      : `${trafficDeltaPct}%`}
                    )
                  </strong>
                  <span className="news-impact-tag">
                    Oleada de demanda global
                  </span>
                </div>
              ) : null}
            </div>

            {!isViewingArchive ? (
              <div
                className="news-duration-bar"
                aria-label={`Vigencia restante: ${activeWorldEvent.remainingTicks} de ${activeWorldEvent.totalTicks} ticks`}
              >
                <div
                  className="news-duration-fill"
                  style={{ width: `${remainingPct}%` }}
                />
              </div>
            ) : null}

            {!isViewingArchive && upcomingWorldEvent ? (
              <div
                className="news-forecast-banner"
                role="status"
                aria-label={`Avance de próxima edición en ${activeWorldEvent.remainingTicks} ticks`}
              >
                <div className="news-forecast-head">
                  <span>🔮 AVANCE PRÓXIMA EDICIÓN</span>
                  <span>En {activeWorldEvent.remainingTicks}t</span>
                </div>
                <strong className="news-forecast-headline">
                  {upcomingWorldEvent.headline}
                </strong>
                <div className="news-forecast-meta">
                  <span>
                    ⚡ Luz:{' '}
                    {
                      formatMarketMultiplier(
                        upcomingWorldEvent.electricityMultiplier,
                      ).percentText
                    }
                  </span>
                  <span>
                    🛒 Tienda:{' '}
                    {
                      formatMarketMultiplier(
                        upcomingWorldEvent.hardwarePriceMultiplier,
                      ).percentText
                    }
                  </span>
                </div>
              </div>
            ) : null}
          </section>

          {/* Interactive Hemeroteca (up to 10 past editions) */}
          {archiveEntries.length > 0 ? (
            <section className="news-archive" aria-label="Ediciones anteriores">
              <div className="news-archive-header">
                <h3 className="news-archive-title">
                  HEMEROTECA RECIENTE ({archiveEntries.length})
                </h3>
                <span className="news-archive-hint">
                  Toca una edición para releerla
                </span>
              </div>
              <ul className="news-archive-list">
                {archiveEntries.map(({ entry, editionNumber }, idx) => {
                  const eInfo = formatMarketMultiplier(
                    entry.electricityMultiplier,
                  );
                  const hInfo = formatMarketMultiplier(
                    entry.hardwarePriceMultiplier,
                  );
                  const isActiveItem = selectedArchiveOffset === idx;
                  return (
                    <li
                      key={`${entry.id}-${entry.endedAtTick}-${idx}`}
                      className="news-archive-item-li"
                    >
                      <button
                        type="button"
                        className={`news-archive-item ${isActiveItem ? 'news-archive-item-active' : ''}`}
                        aria-pressed={isActiveItem}
                        onClick={() =>
                          setSelectedArchiveOffset(isActiveItem ? null : idx)
                        }
                      >
                        <span className="news-archive-headline">
                          <strong>Nº{editionNumber}</strong> · T:
                          {String(entry.startedAtTick).padStart(4, '0')} ·{' '}
                          {entry.headline}
                        </span>
                        <span className="news-archive-meta">
                          ⚡ {eInfo.percentText} · 🛒 {hInfo.percentText}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
        </div>
        </article>
      </div>
    </div>
  );
}
