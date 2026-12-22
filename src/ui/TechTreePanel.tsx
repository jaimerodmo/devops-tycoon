import type { ReactNode } from 'react';
import { TECH_BY_ID } from '../data/index.ts';
import type { TechId, TechNode } from '../data/index.ts';
import type { GameAction, GameState } from '../engine/index.ts';
import { IconBolt, IconNetwork, IconResearch, IconServer } from './DevOpsIcons.tsx';
import './techTreePanel.css';

interface TechBranchDef {
  readonly id: string;
  readonly label: string;
  readonly icon: ReactNode;
  readonly nodeIds: readonly TechId[];
}

const TECH_BRANCHES: readonly TechBranchDef[] = [
  {
    id: 'automation',
    label: 'Automatización & Scripts',
    icon: <IconResearch size={14} />,
    nodeIds: [
      'tech_bash_logrotate',
      'tech_basic_monitoring',
      'tech_watchdog_daemon',
      'tech_vm_live_migration',
    ],
  },
  {
    id: 'hardware',
    label: 'Hardware & Cómputo',
    icon: <IconServer size={14} />,
    nodeIds: ['tech_enterprise_hardware', 'tech_hypervisor_type1'],
  },
  {
    id: 'power_cooling',
    label: 'Energía & Clima',
    icon: <IconBolt size={14} />,
    nodeIds: [
      'tech_ups_surge_protection',
      'tech_power_zone_ups',
      'tech_hot_cold_aisle',
      'tech_crac_precision_cooling',
      'tech_cold_aisle_containment',
      'tech_chiller_industrial_cooling',
    ],
  },
  {
    id: 'network_scale',
    label: 'Red & Escala',
    icon: <IconNetwork size={14} />,
    nodeIds: [
      'tech_cable_management',
      'tech_gigabit_networking',
      'tech_room_expansion_tier2',
    ],
  },
];

export interface TechTreePanelProps {
  readonly gameState: GameState;
  readonly visibleTechTree: readonly TechNode[];
  readonly onDispatch: (action: GameAction) => void;
}

export function TechTreePanel({
  gameState,
  visibleTechTree,
  onDispatch,
}: TechTreePanelProps) {
  const visibleMap = new Map<TechId, TechNode>(
    visibleTechTree.map((t) => [t.id, t]),
  );
  const assignedIds = new Set<TechId>(
    TECH_BRANCHES.flatMap((branch) => branch.nodeIds),
  );
  const extraNodes = visibleTechTree.filter((t) => !assignedIds.has(t.id));

  const active = gameState.research.activeResearch;
  const activePct = active
    ? Math.max(
        0,
        Math.min(
          100,
          Math.round(
            ((active.totalTicks - active.remainingTicks) /
              Math.max(1, active.totalTicks)) *
              100,
          ),
        ),
      )
    : 0;

  const renderBranch = (
    id: string,
    label: string,
    icon: ReactNode,
    nodes: readonly TechNode[],
  ) => {
    if (nodes.length === 0) return null;
    const completedCount = nodes.filter((n) =>
      gameState.research.completedTechIds.includes(n.id),
    ).length;

    return (
      <section
        key={id}
        className="tt-branch"
        aria-label={`Rama I+D: ${label}`}
        data-tech-branch={id}
      >
        <header className="tt-branch-header">
          <span className="tt-branch-title">
            {icon}
            <span>{label}</span>
          </span>
          <span className="tt-branch-count">
            {completedCount}/{nodes.length}
          </span>
        </header>

        <div className="tt-chain">
          {nodes.map((tech, idx) => {
            const completed = gameState.research.completedTechIds.includes(
              tech.id,
            );
            const isResearching = active?.techId === tech.id;
            const prereqsMet = tech.prerequisites.every((req) =>
              gameState.research.completedTechIds.includes(req),
            );
            const canStart =
              !completed &&
              !isResearching &&
              active === null &&
              prereqsMet &&
              gameState.money >= tech.moneyCost;

            const stateClass = completed
              ? 'tt-node-completed'
              : isResearching
                ? 'tt-node-active'
                : canStart
                  ? 'tt-node-available'
                  : 'tt-node-locked';

            return (
              <div key={tech.id}>
                {idx > 0 ? (
                  <div className="tt-connector-row" aria-hidden="true">
                    <svg className="tt-connectors" viewBox="0 0 24 14">
                      <path
                        d="M12 0V14"
                        stroke={completed || prereqsMet ? '#22d3ee' : '#475569'}
                        strokeWidth={2}
                        strokeDasharray={completed || prereqsMet ? undefined : '3 3'}
                      />
                      <circle
                        cx="12"
                        cy="12"
                        r="2.4"
                        fill={completed || prereqsMet ? '#22d3ee' : '#475569'}
                      />
                    </svg>
                  </div>
                ) : null}

                <article
                  className={`tt-node ${stateClass}`}
                  data-tech-node={tech.id}
                >
                  <div className="tt-node-top">
                    <div className="tt-node-meta">
                      <span className="tt-node-name">{tech.name}</span>
                      <div className="tt-badges">
                        <span className="tt-badge">
                          Era {tech.era} · T{String(tech.tier)}
                        </span>
                        <span className="tt-badge">${tech.moneyCost}</span>
                        <span className="tt-badge">{tech.researchTicks}t</span>
                        {completed ? (
                          <span className="tt-badge tt-badge-ok">
                            Completado
                          </span>
                        ) : isResearching ? (
                          <span className="tt-badge tt-badge-active">
                            En curso
                          </span>
                        ) : canStart ? (
                          <span className="tt-badge tt-badge-warn">
                            Disponible
                          </span>
                        ) : (
                          <span className="tt-badge">Bloqueado</span>
                        )}
                      </div>
                      <span className="tt-node-desc">{tech.description}</span>
                      {!completed && !prereqsMet ? (
                        <span className="tt-badge tt-badge-warn">
                          Requiere:{' '}
                          {tech.prerequisites
                            .map((reqId) => TECH_BY_ID[reqId].name)
                            .join(' + ')}
                        </span>
                      ) : null}
                    </div>

                    <button
                      type="button"
                      className={`tt-action-btn ${
                        canStart ? 'tt-action-btn-ready' : ''
                      }`}
                      disabled={!canStart}
                      onClick={() =>
                        onDispatch({
                          type: 'START_RESEARCH',
                          techId: tech.id,
                        })
                      }
                    >
                      {completed
                        ? 'Listo'
                        : isResearching
                          ? `${active?.remainingTicks ?? 0}t`
                          : `Investigar $${tech.moneyCost}`}
                    </button>
                  </div>
                </article>
              </div>
            );
          })}
        </div>
      </section>
    );
  };

  return (
    <div className="tt-root" data-testid="tech-tree-panel">
      {active ? (
        <div className="tt-active-banner" role="status" aria-live="polite">
          <div className="tt-active-head">
            <span>Investigando: {TECH_BY_ID[active.techId].name}</span>
            <span>{activePct}%</span>
          </div>
          <div className="tt-progress-track">
            <div
              className="tt-progress-fill"
              style={{ width: `${activePct}%` }}
            />
          </div>
          <span className="tt-active-sub">
            Restan {active.remainingTicks} / {active.totalTicks} ticks
          </span>
        </div>
      ) : null}

      {TECH_BRANCHES.map((branch) => {
        const nodes = branch.nodeIds
          .map((id) => visibleMap.get(id))
          .filter((n): n is TechNode => n !== undefined);
        return renderBranch(branch.id, branch.label, branch.icon, nodes);
      })}

      {extraNodes.length > 0
        ? renderBranch(
            'other',
            'Especializaciones',
            <IconResearch size={14} />,
            extraNodes,
          )
        : null}
    </div>
  );
}
