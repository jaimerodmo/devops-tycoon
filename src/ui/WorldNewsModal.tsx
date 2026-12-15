import { useEffect } from 'react';
import type { GameState } from '../engine/index.ts';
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

export function WorldNewsModal({ gameState, onClose }: WorldNewsModalProps) {
  const { activeWorldEvent, worldEventHistory, tick, currentEra } = gameState;
  const category = getWorldEventCategory(activeWorldEvent);
  const sectionKicker = getNewsSectionKicker(category);
  const elec = formatMarketMultiplier(activeWorldEvent.electricityMultiplier);
  const hw = formatMarketMultiplier(activeWorldEvent.hardwarePriceMultiplier);
  const editionNumber = worldEventHistory.length + 1;
  const secondColumnCopy = getNewspaperSecondColumnCopy(activeWorldEvent);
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
  const recentArchive = [...worldEventHistory].slice(-3).reverse();

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  return (
    <div
      className="news-modal-backdrop"
      role="presentation"
      onClick={onClose}
    >
      <article
        id="world-news-modal"
        className="news-paper"
        role="dialog"
        aria-modal="true"
        aria-labelledby="news-paper-headline"
        onClick={(e) => e.stopPropagation()}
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
            <span>EDICIÓN Nº {editionNumber}</span>
            <span>
              ERA {currentEra} · TICK {String(tick).padStart(4, '0')}
            </span>
            <span>2 BITS</span>
          </div>
        </header>

        <div className="news-scroll-body">
          {/* Section Kicker */}
          <div className="news-kicker-row">
            <span className="news-kicker-stamp">{sectionKicker}</span>
            <span className="news-kicker-ticks">
              Restan {activeWorldEvent.remainingTicks}t
            </span>
          </div>

          {/* Main Serif Headline */}
          <h2 id="news-paper-headline" className="news-headline">
            {activeWorldEvent.headline}
          </h2>

          {/* Monochrome Engraving Illustration */}
          <NewsEngravingSvg illustrationKey={activeWorldEvent.illustrationKey} />

          {/* Two-Column Printed Newspaper Article Body */}
          <div className="news-columns">
            <p className="news-lead-para">{activeWorldEvent.subheadline}</p>
            <p className="news-body-para">{secondColumnCopy}</p>
          </div>

          {/* Market Impact Section */}
          <section
            className="news-impact-section"
            aria-label="Impacto activo en el mercado"
          >
            <div className="news-impact-heading">
              <span>IMPACTO EN EL MERCADO</span>
              <span className="news-impact-remaining">
                {activeWorldEvent.remainingTicks} / {activeWorldEvent.totalTicks}{' '}
                ticks restantes
              </span>
            </div>

            <div className="news-impact-grid">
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
            </div>

            <div
              className="news-duration-bar"
              aria-label={`Vigencia restante: ${activeWorldEvent.remainingTicks} de ${activeWorldEvent.totalTicks} ticks`}
            >
              <div
                className="news-duration-fill"
                style={{ width: `${remainingPct}%` }}
              />
            </div>
          </section>

          {/* Compact Recent Archive */}
          {recentArchive.length > 0 ? (
            <section className="news-archive" aria-label="Ediciones anteriores">
              <h3 className="news-archive-title">HEMEROTECA RECIENTE</h3>
              <ul className="news-archive-list">
                {recentArchive.map((entry, idx) => {
                  const eInfo = formatMarketMultiplier(
                    entry.electricityMultiplier,
                  );
                  const hInfo = formatMarketMultiplier(
                    entry.hardwarePriceMultiplier,
                  );
                  return (
                    <li
                      key={`${entry.id}-${entry.endedAtTick}-${idx}`}
                      className="news-archive-item"
                    >
                      <span className="news-archive-headline">
                        T:{String(entry.startedAtTick).padStart(4, '0')} ·{' '}
                        {entry.headline}
                      </span>
                      <span className="news-archive-meta">
                        ⚡ {eInfo.percentText} · 🛒 {hInfo.percentText}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
        </div>
      </article>
    </div>
  );
}
