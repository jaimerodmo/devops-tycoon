import { CREW_ROLES, CREW_ROLES_BY_ID } from '../data/index.ts';
import { getMaxCrewSlots } from '../engine/index.ts';
import type { GameAction, GameState } from '../engine/index.ts';
import { IconCrew } from './DevOpsIcons.tsx';
import './crewPanel.css';

export interface CrewPanelProps {
  readonly gameState: GameState;
  readonly onDispatch: (action: GameAction) => void;
}

export function CrewPanel({ gameState, onDispatch }: CrewPanelProps) {
  const { crew, room, currentEra, money } = gameState;
  const maxSlots = getMaxCrewSlots(room.roomTier);
  const hiredByRole = new Set(crew.members.map((m) => m.roleId));
  const salaryBurn = crew.members.reduce((sum, member) => {
    const def = CREW_ROLES_BY_ID[member.roleId];
    if (!def) return sum;
    return sum + (member.shiftMode === 'rest' ? def.salaryPerTick * 0.5 : def.salaryPerTick);
  }, 0);

  return (
    <div className="cw-panel" data-testid="crew-panel">
      <div className="cw-summary">
        <div className="cw-summary-title">
          <IconCrew size={15} />
          <strong>Equipo DevOps</strong>
        </div>
        <div className="cw-summary-pills">
          <span className="cw-pill cw-pill-cyan">
            {crew.members.length}/{maxSlots} plazas
          </span>
          <span className="cw-pill cw-pill-amber">
            -${salaryBurn.toFixed(2)}/t
          </span>
        </div>
      </div>

      {crew.members.length > 0 ? (
        <div className="cw-section">
          <h4 className="cw-section-title">En plantilla</h4>
          {crew.members.map((member) => {
            const def = CREW_ROLES_BY_ID[member.roleId];
            if (!def) return null;
            const accentHex = `#${def.accentColorHex.toString(16).padStart(6, '0')}`;
            const isResting = member.shiftMode === 'rest';
            return (
              <article
                key={member.id}
                className="cw-card cw-card-hired"
                style={{ borderLeftColor: accentHex }}
                data-testid={`crew-member-${member.roleId}`}
              >
                <div className="cw-card-head">
                  <div>
                    <strong className="cw-name">{member.name}</strong>
                    <span className="cw-role">{def.title}</span>
                  </div>
                  <span className={`cw-pill ${isResting ? 'cw-pill-muted' : 'cw-pill-emerald'}`}>
                    {isResting
                      ? 'Descanso'
                      : member.onBreakTicks > 0
                        ? `Café ${member.onBreakTicks}t`
                        : 'En guardia'}
                  </span>
                </div>

                <div className="cw-task-line">
                  <span>{member.activeTaskLabel ?? 'Patrullando sala'}</span>
                  <span className="cw-salary">
                    -${(isResting ? def.salaryPerTick * 0.5 : def.salaryPerTick).toFixed(2)}/t
                  </span>
                </div>

                <div className="cw-fatigue-wrap" aria-label={`Fatiga ${Math.round(member.fatigue)}%`}>
                  <div className="cw-fatigue-track">
                    <div
                      className={`cw-fatigue-fill ${member.fatigue >= 80 ? 'cw-fatigue-warn' : ''}`}
                      style={{ width: `${Math.min(100, Math.round(member.fatigue))}%` }}
                    />
                  </div>
                  <span className="cw-fatigue-val">
                    Fatiga {Math.round(member.fatigue)}%
                  </span>
                </div>

                <div className="cw-actions">
                  <button
                    type="button"
                    className={`cw-btn ${!isResting ? 'cw-btn-active' : ''}`}
                    onClick={() =>
                      onDispatch({
                        type: 'SET_CREW_SHIFT',
                        memberId: member.id,
                        shiftMode: isResting ? 'active' : 'rest',
                      })
                    }
                  >
                    {isResting ? 'Activar turno' : 'Descanso (50%)'}
                  </button>
                  <button
                    type="button"
                    className="cw-btn cw-btn-danger"
                    onClick={() =>
                      onDispatch({
                        type: 'FIRE_CREW_MEMBER',
                        memberId: member.id,
                      })
                    }
                  >
                    Despedir
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : null}

      <div className="cw-section">
        <h4 className="cw-section-title">Candidatos disponibles</h4>
        {CREW_ROLES.filter((role) => !hiredByRole.has(role.id)).map((role) => {
          const accentHex = `#${role.accentColorHex.toString(16).padStart(6, '0')}`;
          const eraOk = currentEra >= role.minEra;
          const slotOk = crew.members.length < maxSlots;
          const canAfford = money >= role.hireCost;
          const canHire = eraOk && slotOk && canAfford;

          return (
            <article
              key={role.id}
              className="cw-card"
              style={{ borderLeftColor: accentHex }}
              data-testid={`crew-candidate-${role.id}`}
            >
              <div className="cw-card-head">
                <div>
                  <strong className="cw-name">{role.defaultName}</strong>
                  <span className="cw-role">{role.title}</span>
                </div>
                <span className="cw-pill cw-pill-amber">
                  -${role.salaryPerTick.toFixed(2)}/t
                </span>
              </div>

              <p className="cw-bio">“{role.bio}”</p>
              <p className="cw-specialty">{role.specialtySummary}</p>

              <div className="cw-actions">
                <button
                  type="button"
                  className="cw-btn cw-btn-hire"
                  disabled={!canHire}
                  onClick={() =>
                    onDispatch({
                      type: 'HIRE_CREW_MEMBER',
                      roleId: role.id,
                    })
                  }
                >
                  {!eraOk
                    ? `Requiere Era ${role.minEra}`
                    : !slotOk
                      ? 'Sin plazas libres'
                      : `Contratar ($${role.hireCost})`}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
