import React, { useMemo, useState } from 'react';
import './Home.css';

type RoleId = 'orchestrator' | 'researcher' | 'keeper' | 'writer' | 'critic' | 'planner';

interface Role {
  id: RoleId;
  name: string;
  icon: string;
  step: string;
  status: 'Completed' | 'Active' | 'Ready';
  responsibility: string;
  inbound: string[];
  outputs: string[];
  agent: string;
}

const roles: Role[] = [
  {
    id: 'orchestrator',
    name: 'Orchestrator',
    icon: '⌘',
    step: 'Step 1 of 7',
    status: 'Completed',
    responsibility: 'Translate user intent into a scoped workflow plan and project brief.',
    inbound: ['User request', 'Project profile'],
    outputs: ['writing.plan', 'writing.task_brief'],
    agent: 'orchestrator-v0.2.1',
  },
  {
    id: 'researcher',
    name: 'Canon Researcher',
    icon: '⌕',
    step: 'Step 2 of 7',
    status: 'Completed',
    responsibility: 'Retrieve canonical evidence from shared sources without polluting writer context.',
    inbound: ['Project Brief', 'Canon Sources', 'FTS5 Search'],
    outputs: ['writing.canon_evidence', 'handoff.summary'],
    agent: 'canon-researcher-v0.2.1',
  },
  {
    id: 'keeper',
    name: 'Character Keeper',
    icon: '♙',
    step: 'Step 3 of 7',
    status: 'Completed',
    responsibility: 'Maintain character continuity, tone memory, and arc constraints.',
    inbound: ['Canon Evidence', 'Character Sheets'],
    outputs: ['writing.character_sheet', 'continuity notes'],
    agent: 'character-keeper-v0.2.1',
  },
  {
    id: 'writer',
    name: 'Writer',
    icon: '✎',
    step: 'Step 4 of 7',
    status: 'Active',
    responsibility: 'Transform research into clear, compelling narrative while preserving shared context.',
    inbound: ['From Character Keeper', 'From Canon Researcher', 'Revision Brief'],
    outputs: ['Scene draft', 'Inline questions', 'Evidence requests'],
    agent: 'writer-v0.2.1',
  },
  {
    id: 'critic',
    name: 'Critic',
    icon: '◇',
    step: 'Step 5 of 7',
    status: 'Ready',
    responsibility: 'Evaluate the draft against brief, canon evidence, and safety constraints.',
    inbound: ['Draft v1', 'Task Brief', 'Canon Evidence'],
    outputs: ['writing.critique', 'approval decision'],
    agent: 'critic-v0.2.1',
  },
  {
    id: 'planner',
    name: 'Revision Planner',
    icon: '☷',
    step: 'Step 6 of 7',
    status: 'Ready',
    responsibility: 'Convert critique into a concise revision brief before writer rework.',
    inbound: ['Critique Report', 'User feedback'],
    outputs: ['writing.revision_brief', 'rework target'],
    agent: 'revision-planner-v0.2.1',
  },
];

const contextItems = [
  { title: 'Project Brief', count: '1', body: 'Solaris Dossier explores the historical, cultural, and technical dimensions of the accord.', meta: 'Updated May 14 · 1.2 KB', icon: '▧' },
  { title: 'Canon Sources', count: '24', body: 'Canonical texts, interviews, archival materials, and scene notes.', meta: '24 docs · 3 new', icon: '▤' },
  { title: 'Artifacts', count: '12', body: 'Claims maps, timelines, glossary, datasets, and diagrams.', meta: '12 items · 2 updated', icon: '◈' },
  { title: 'Handoff Summary', count: '7', body: 'Latest: Revision Brief → Writer. Key findings persist across role switches.', meta: 'May 14 · View latest', icon: '↔' },
  { title: 'Revision Brief', count: '2', body: 'Focus: narrative flow, scene integration, consequence clarity.', meta: 'Updated May 13', icon: '✐' },
];

const timeline = [
  'Orchestrator',
  'Canon Researcher',
  'Character Keeper',
  'Writer',
  'Critic',
  'Revision Brief',
  'Writer Rework',
];

const artifactRail = [
  { name: 'Draft v1', by: 'Writer', detail: '1,642 words', state: 'done' },
  { name: 'Critique Report', by: 'Critic', detail: '15 findings', state: 'done' },
  { name: 'Revision Brief', by: 'Critic', detail: '12 actions', state: 'done' },
  { name: 'Draft v2', by: 'Writer', detail: 'In progress', state: 'active' },
];

export const Home: React.FC = () => {
  const [activeRoleId, setActiveRoleId] = useState<RoleId>('writer');
  const activeRole = useMemo(
    () => roles.find(role => role.id === activeRoleId) ?? roles[3],
    [activeRoleId]
  );

  return (
    <main className="babel-shell">
      <header className="topbar">
        <div className="brand">
          <div className="tower-mark" aria-hidden="true">▥</div>
          <div>
            <strong>PROJECT BABEL</strong>
            <span>Role-Oriented Agent Workspace Kernel</span>
          </div>
        </div>
        <div className="top-control"><span>Project</span><b>Solaris Dossier</b></div>
        <div className="top-control"><span>Pack</span><b>Writing Pack v0.2</b></div>
        <div className="shared-pill"><span className="dot" />Context <b>Shared</b></div>
        <div className="budget"><span>Token Budget</span><b>412K / 1.20M</b><i /></div>
        <div className="health"><span className="dot" />Server Health <b>Healthy</b></div>
        <button className="run-button">▶ Run</button>
        <button className="ghost-button">Save Snapshot</button>
        <button className="ghost-button">Handoff</button>
      </header>

      <section className="workspace-grid">
        <aside className="panel context-panel">
          <div className="panel-title">
            <h2>Context Workspace</h2>
            <span>⌃</span>
          </div>
          <div className="shared-card">
            <b>Shared context persists across role switches.</b>
            <span>Switching roles does not reset context. All roles share one context workspace.</span>
          </div>
          {contextItems.map(item => (
            <article className="context-card" key={item.title}>
              <div className="context-icon">{item.icon}</div>
              <div>
                <div className="context-heading"><b>{item.title}</b><span>{item.count}</span></div>
                <p>{item.body}</p>
                <small>{item.meta}</small>
              </div>
            </article>
          ))}
          <article className="policy-card">
            <div className="context-heading"><b>Context Safety Layers</b><span>7</span></div>
            <div className="policy-tags"><span>PII: Strict</span><span>Tone: Cohesive</span><span>Bias: Monitored</span></div>
            <small>7 policies active · Last scan: 2h ago</small>
          </article>
          <label className="search-card">
            <span>FTS5 Search</span>
            <input placeholder="Search across sources, artifacts, notes..." />
          </label>
        </aside>

        <section className="center-stage">
          <section className="panel timeline-panel">
            <div className="section-heading">
              <div><h2>Workflow Timeline</h2><span>Role flow for this pack</span></div>
              <div className="legend"><span>→ Forward flow</span><span className="gold">↝ Rework loop</span></div>
            </div>
            <div className="timeline-row">
              {timeline.map((name, index) => (
                <React.Fragment key={name}>
                  <button
                    className={`timeline-node ${name === activeRole.name ? 'active' : ''}`}
                    onClick={() => {
                      const role = roles.find(item => item.name === name);
                      if (role) setActiveRoleId(role.id);
                    }}
                  >
                    <span>{index + 1}</span>
                    <b>{name}</b>
                    <small>{index < 4 ? 'Completed' : index === 4 ? 'Ready' : 'Pending'}</small>
                  </button>
                  {index < timeline.length - 1 && <i className="flow-arrow">→</i>}
                </React.Fragment>
              ))}
            </div>
            <div className="rework-line">Critic rejection creates Revision Brief, then returns to Writer Rework without resetting context.</div>
          </section>

          <section className="panel role-switcher-panel">
            <div className="section-heading compact">
              <div><h2>Role Switcher</h2><span>No context reset on role switch. Same sources, artifacts, and handoffs remain mounted.</span></div>
            </div>
            <div className="role-switcher">
              {roles.map(role => (
                <button
                  key={role.id}
                  className={role.id === activeRoleId ? 'selected' : ''}
                  onClick={() => setActiveRoleId(role.id)}
                >
                  <span>{role.icon}</span>{role.name}
                </button>
              ))}
            </div>
          </section>

          <section className="panel editor-panel">
            <div className="tabs"><b>Draft</b><span>Notes 8</span><span>References 16</span><em>Words: 2,134 · Chars: 12,845</em></div>
            <div className="editor-toolbar"><span>Paragraph</span><b>B</b><b>I</b><b>U</b><b>↶</b><b>↷</b><small>Active Role: {activeRole.name}</small></div>
            <article className="draft-page">
              <div>
                <h1>Continuation Draft: Chapter 12 Scene Rewrite</h1>
                <p>Rain needled the windows of the Observatory, thin and relentless, like the city itself refusing to sleep. Mira stood with her back to the glass, the skyline a blurred wash of sodium and shadow.</p>
                <p>The dossier lay open on the table, its edges curling from too many hands. She hadn&apos;t meant to come back here tonight. She had.</p>
                <p>The elevator chimed. Footsteps. Slow. Deliberate. Kellan.</p>
                <p>“You said you&apos;d call,” he murmured, closing the door behind him.</p>
                <p>She didn&apos;t turn. “I said I&apos;d decide.”</p>
                <p>He moved closer, careful not to crowd her. “There&apos;s a window if we move now. They&apos;re shifting resources east after the blackout. It won&apos;t last.”</p>
              </div>
              <div className="blueprint-watermark">BABEL<br />STRUCTURE<br />v0.2</div>
            </article>
            <div className="artifact-rail">
              {artifactRail.map((artifact, index) => (
                <React.Fragment key={artifact.name}>
                  <div className={`artifact ${artifact.state}`}>
                    <b>{artifact.name}</b>
                    <span>by {artifact.by}</span>
                    <small>{artifact.detail}</small>
                  </div>
                  {index < artifactRail.length - 1 && <i>→</i>}
                </React.Fragment>
              ))}
            </div>
          </section>
        </section>

        <aside className="panel inspector-panel">
          <div className="panel-title"><h2>Role Inspector</h2><span>⌃</span></div>
          <div className="active-role-card">
            <span>{activeRole.icon}</span>
            <div><small>Active Role</small><h3>{activeRole.name}</h3></div>
            <em>{activeRole.step}</em>
          </div>
          <section className="inspector-section">
            <h4>Role Responsibilities</h4>
            <p>{activeRole.responsibility}</p>
          </section>
          <section className="inspector-section">
            <h4>Inbound Context</h4>
            {activeRole.inbound.map(item => <div className="mini-row" key={item}>▧ {item}<span>mounted</span></div>)}
          </section>
          <section className="inspector-section">
            <h4>Expected Outputs</h4>
            <ul>{activeRole.outputs.map(item => <li key={item}>{item}</li>)}</ul>
          </section>
          <section className="inspector-section handoff-targets">
            <h4>Handoff Targets</h4>
            <button>Send to Critic <span>→</span></button>
            <button>Request Canon Evidence <span>→</span></button>
            <button>Create Revision Brief <span>→</span></button>
            <button>Send to Writer Rework <span>→</span></button>
          </section>
          <section className="activity-log">
            <h4>Activity Log <a>View all</a></h4>
            <p><span />10:12 Canon Researcher completed handoff</p>
            <p><span />10:12 Writer started shared-context session</p>
            <p><span />09:58 Orchestrator updated goals</p>
            <p><span />09:45 Research Pack added 3 sources</p>
          </section>
        </aside>
      </section>

      <footer className="statusbar">
        <span>● Install: Passed</span>
        <span>● Typecheck: Passed</span>
        <span>● Tests: Passed</span>
        <span>● Server Health: 200 OK</span>
        <span>● Pack Validation: Passed</span>
        <b>Session ID: 7f2c9d1e · Agent: {activeRole.agent}</b>
      </footer>
    </main>
  );
};
